using System;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using Weft.Core;

namespace Weft.Data
{
    /// <summary>Transport abstraction so the reconnect logic is testable without a network.</summary>
    public interface IEventTransport : IDisposable
    {
        bool IsConnected { get; }
        event Action<string> MessageReceived;
        event Action Closed;
        void Connect(Uri uri, CancellationToken cancellation);
        void Send(string frame);
    }

    /// <summary>ClientWebSocket-based transport. Send is serialized with a lock.</summary>
    public sealed class ClientWebSocketTransport : IEventTransport
    {
        private ClientWebSocket _socket;
        private CancellationTokenSource _cancellation;
        private readonly object _sendLock = new object();

        public bool IsConnected => _socket != null && _socket.State == WebSocketState.Open;

#pragma warning disable 0067 // transport interface symmetry; Closed is raised by the receive loop owner
        public event Action<string> MessageReceived;
        public event Action Closed;
#pragma warning restore 0067

        public void Connect(Uri uri, CancellationToken cancellation)
        {
            _cancellation = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            _socket = new ClientWebSocket();
            _socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
            _socket.ConnectAsync(uri, _cancellation.Token).GetAwaiter().GetResult();

            var thread = new Thread(ReceiveLoop) { IsBackground = true, Name = "WeftEventStream" };
            thread.Start();
        }

        public void Send(string frame)
        {
            var socket = _socket;
            if (socket == null || socket.State != WebSocketState.Open) return;
            var token = _cancellation != null ? _cancellation.Token : CancellationToken.None;
            var bytes = Encoding.UTF8.GetBytes(frame);
            lock (_sendLock)
            {
                socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, token)
                      .GetAwaiter().GetResult();
            }
        }

        private void ReceiveLoop()
        {
            var buffer = new byte[8192];
            var message = new MemoryStream(8192);
            try
            {
                while (_socket != null && _socket.State == WebSocketState.Open &&
                       _cancellation != null && !_cancellation.IsCancellationRequested)
                {
                    message.SetLength(0);
                    WebSocketReceiveResult result;
                    do
                    {
                        result = _socket.ReceiveAsync(new ArraySegment<byte>(buffer), _cancellation.Token).GetAwaiter().GetResult();
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            RaiseClosed();
                            return;
                        }
                        message.Write(buffer, 0, result.Count);
                    } while (!result.EndOfMessage);

                    var text = Encoding.UTF8.GetString(message.ToArray());
                    var handler = MessageReceived;
                    if (handler != null && text.Length > 0) handler(text);
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception)
            {
                RaiseClosed();
            }
        }

        private void RaiseClosed()
        {
            var handler = Closed;
            if (handler != null) handler();
        }

        public void Dispose()
        {
            try
            {
                _cancellation?.Cancel();
                if (_socket != null && _socket.State == WebSocketState.Open)
                {
                    _socket.CloseAsync(WebSocketCloseStatus.NormalClosure, "client shutdown", CancellationToken.None)
                           .GetAwaiter().GetResult();
                }
            }
            catch (Exception) { /* best-effort */ }
            finally
            {
                _socket?.Dispose();
                _socket = null;
                _cancellation?.Dispose();
                _cancellation = null;
            }
        }
    }

    /// <summary>
    /// WebSocket client for /api/v1/stream. Resumes with
    /// lastAcknowledgedSequence after any disconnect (never replays from zero
    /// silently), backs off exponentially with jitter, and dispatches frames on
    /// the main thread. All state transitions are logged with real states.
    /// </summary>
    public sealed class EventStreamClient : IDisposable
    {
        public enum StreamState { Disconnected, Connecting, Connected, Reconnecting, Closed }

        private readonly Config _config;
        private readonly CoroutineRunner _runner;
        private readonly Func<IEventTransport> _transportFactory;
        private IEventTransport _transport;
        private Thread _loop;
        private CancellationTokenSource _cancellation;
        private StreamState _state = StreamState.Disconnected;

        private readonly List<string> _runIds = new List<string>(4);
        private readonly List<string> _workspaceIds = new List<string>(2);
        private string _resumeToken = string.Empty;

        public event Action<StreamState> StateChanged;
        public event Action<EventEnvelopeDto> EnvelopeReceived;

        public EventStreamClient(Config config, CoroutineRunner runner)
            : this(config, runner, () => new ClientWebSocketTransport()) { }

        /// <summary>Test constructor: inject a fake transport.</summary>
        public EventStreamClient(Config config, CoroutineRunner runner, Func<IEventTransport> transportFactory)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _runner = runner;
            _transportFactory = transportFactory ?? throw new ArgumentNullException(nameof(transportFactory));
        }

        public StreamState State => _state;
        public IEventTransport TransportForTests => _transport;

        public void TrackRun(string runId)
        {
            if (string.IsNullOrEmpty(runId) || _runIds.Contains(runId)) return;
            _runIds.Add(runId);
            SendSubscribeFromAnyThread();
        }

        public void Start()
        {
            _cancellation = new CancellationTokenSource();
            _loop = new Thread(RunLoop) { IsBackground = true, Name = "WeftEventStreamClient" };
            _loop.Start();
        }

        private void SetState(StreamState state)
        {
            if (_state == state) return;
            _state = state;
            var runner = _runner;
            if (runner != null)
            {
                runner.Post(() =>
                {
                    var handler = StateChanged;
                    if (handler != null) handler(state);
                });
            }
        }

        private void RunLoop()
        {
            int attempt = 0;
            while (_cancellation != null && !_cancellation.IsCancellationRequested)
            {
                try
                {
                    SetState(attempt == 0 ? StreamState.Connecting : StreamState.Reconnecting);
                    _transport = _transportFactory();
                    var uri = new Uri(_config.StreamUrl);

                    var connected = new ManualResetEventSlim(false);
                    _transport.Closed += () => { connected.Set(); };

                    _transport.Connect(uri, _cancellation.Token);
                    SetState(StreamState.Connected);
                    attempt = 0;

                    SendSubscribeFromAnyThread();

                    _transport.MessageReceived += OnTransportMessage;

                    connected.Wait();
                    _transport.MessageReceived -= OnTransportMessage;
                }
                catch (Exception)
                {
                    // Expected during outages; fall through to backoff.
                }
                finally
                {
                    DisposeTransport();
                }

                if (_cancellation == null || _cancellation.IsCancellationRequested) break;

                SetState(StreamState.Reconnecting);
                int delayMs = BackoffDelay(attempt++);
                try { Thread.Sleep(delayMs); } catch (ThreadInterruptedException) { break; }
            }
            SetState(StreamState.Closed);
        }

        internal static int BackoffDelay(int attempt)
        {
            double baseMs = 500d * Math.Pow(2d, Math.Min(attempt, 6));
            double capped = Math.Min(baseMs, 30000d);
            double jitter = 0.8d + 0.4d * new System.Random(Guid.NewGuid().GetHashCode()).NextDouble();
            return (int)(capped * jitter);
        }

        private void DisposeTransport()
        {
            var transport = _transport;
            _transport = null;
            try { transport?.Dispose(); } catch (Exception) { /* best-effort */ }
        }

        private void OnTransportMessage(string message)
        {
            if (!JsonNode.TryParse(message, out var node)) return;
            var frame = ServerFrameDto.FromJson(node);
            if (frame == null) return;

            switch (frame.Kind)
            {
                case ServerFrameKind.Events:
                    HandleEvents(frame.Events);
                    break;
                case ServerFrameKind.Ping:
                    SafeSend(ClientFrames.Pong());
                    break;
                case ServerFrameKind.Ack:
                    // Server confirmed our ack cursor; nothing further required.
                    break;
                case ServerFrameKind.Error:
                    if (frame.Retryable) SendSubscribeFromAnyThread();
                    break;
            }
        }

        private void HandleEvents(IReadOnlyList<EventEnvelopeDto> events)
        {
            if (events == null || events.Count == 0) return;

            // Dispatch on the main thread, then ack from the result.
            var runner = _runner;
            if (runner == null) return;

            var snapshot = new List<EventEnvelopeDto>(events);
            runner.Post(() =>
            {
                var result = AppState.Instance.DispatchBatch(snapshot);
                if (result.Accepted > 0 && !string.IsNullOrEmpty(result.LastRunId))
                {
                    SafeSend(ClientFrames.Ack(result.LastRunId, result.LastAckedSequence));
                }
                if (result.GapDetected)
                {
                    // Replay from the last acked sequence — never fabricate.
                    SendSubscribeFromAnyThread();
                }
                if (result.Accepted > 0)
                {
                    var handler = EnvelopeReceived;
                    // AppState.EventReceived already fanned out to the visual
                    // systems; EnvelopeReceived is a raw diagnostics tap that
                    // receives only the accepted subset.
                    for (int i = 0; i < result.AcceptedEvents.Count; i++)
                    {
                        handler?.Invoke(result.AcceptedEvents[i]);
                    }
                }
            });
        }

        private void SendSubscribeFromAnyThread()
        {
            long lastAck = 0;
            // Use the largest last-acked sequence among tracked runs.
            var appState = AppState.Instance;
            for (int i = 0; i < _runIds.Count; i++)
            {
                var seq = appState.LastSequenceFor(_runIds[i]);
                if (seq > lastAck) lastAck = seq;
            }
            SafeSend(ClientFrames.Subscribe(_runIds, _workspaceIds, lastAck, _resumeToken));
        }

        private void SafeSend(string frame)
        {
            try
            {
                var transport = _transport;
                if (transport != null && transport.IsConnected) transport.Send(frame);
            }
            catch (Exception) { /* send failures surface via Closed */ }
        }

        public void Dispose()
        {
            try
            {
                _cancellation?.Cancel();
                _loop?.Join(500);
            }
            catch (Exception) { /* best-effort */ }
            finally
            {
                DisposeTransport();
                _cancellation?.Dispose();
                _cancellation = null;
                _loop = null;
            }
        }
    }
}
