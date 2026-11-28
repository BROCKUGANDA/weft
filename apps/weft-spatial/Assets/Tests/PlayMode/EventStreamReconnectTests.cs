using System;
using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Weft.Core;
using Weft.Data;

namespace Weft.Tests
{
    /// <summary>
    /// Reconnect contract: after any disconnect the client resubscribes with
    /// lastAcknowledgedSequence — it never silently replays from zero or drops
    /// the cursor.
    /// </summary>
    public sealed class EventStreamReconnectTests
    {
        private sealed class FakeTransport : IEventTransport
        {
            public int Index;
            public int ConnectCount;
            public readonly List<string> Sent = new List<string>(8);

            public bool IsConnected { get; private set; }
            public event Action<string> MessageReceived;
            public event Action Closed;

            public void Connect(Uri uri, System.Threading.CancellationToken cancellation)
            {
                ConnectCount++;
                IsConnected = true;
            }

            public void Send(string frame)
            {
                Sent.Add(frame);
            }

            public void RaiseMessage(string message)
            {
                var handler = MessageReceived;
                if (handler != null) handler(message);
            }

            public void RaiseClosed()
            {
                IsConnected = false;
                var handler = Closed;
                if (handler != null) handler();
            }

            public void Dispose()
            {
                IsConnected = false;
            }
        }

        private FakeTransport _activeTransport;
        private EventStreamClient _client;
        private CoroutineRunner _runner;

        [UnitySetUp]
        public IEnumerator SetUp()
        {
            var host = new GameObject("[TestRunner]");
            _runner = host.AddComponent<CoroutineRunner>();
            AppState.Instance.ResetForTests();
            yield return null;
        }

        [UnityTearDown]
        public IEnumerator TearDown()
        {
            if (_client != null) _client.Dispose();
            AppState.Instance.ResetForTests();
            yield return null;
        }

        private EventStreamClient CreateClient()
        {
            var config = new Config();
            return new EventStreamClient(config, _runner, () =>
            {
                _activeTransport = new FakeTransport { Index = _activeTransport != null ? _activeTransport.Index + 1 : 0 };
                return _activeTransport;
            });
        }

        private static string EventsFrame(long sequence, string type)
        {
            return "{\"kind\":\"events\",\"events\":[{" +
                   "\"eventId\":\"evt_test_" + sequence.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\"," +
                   "\"schemaVersion\":1,\"type\":\"" + type + "\",\"sequence\":" +
                   sequence.ToString(System.Globalization.CultureInfo.InvariantCulture) + "," +
                   "\"occurredAt\":\"2026-11-27T09:00:00Z\"," +
                   "\"organizationId\":\"org_test\"," +
                   "\"runId\":\"run_test\"," +
                   "\"correlationId\":\"req_test\"}]}";
        }

        [UnityTest]
        public IEnumerator Reconnect_ResubscribesWithLastAcknowledgedSequence()
        {
            _client = CreateClient();
            _client.TrackRun("run_test");
            _client.Start();

            // First connection: deliver two sequenced events.
            yield return WaitUntil(() => _activeTransport != null && _activeTransport.ConnectCount == 1, 2f);
            Assert.IsNotNull(_activeTransport, "transport should have connected");

            _activeTransport.RaiseMessage(EventsFrame(1, "run.created"));
            yield return WaitForMainThread(0.3f);
            _activeTransport.RaiseMessage(EventsFrame(2, "run.started"));
            yield return WaitForMainThread(0.3f);

            Assert.AreEqual(2, AppState.Instance.LastSequenceFor("run_test"), "state must advance to sequence 2");

            // Simulate a drop; the client must reconnect and resume from 2.
            _activeTransport.RaiseClosed();

            yield return WaitUntil(() => _activeTransport != null && _activeTransport.Index >= 1 && _activeTransport.ConnectCount >= 2, 6f);

            var resumed = _activeTransport;
            yield return WaitUntil(() => resumed.Sent.Find(FindSubscribe) != null, 2f);

            string subscribe = resumed.Sent.Find(FindSubscribe);
            Assert.IsTrue(subscribe.Contains("\"lastAcknowledgedSequence\":2"),
                "reconnect must resume from lastAcknowledgedSequence=2, got: " + subscribe);
        }

        [UnityTest]
        public IEnumerator DuplicateSequences_AreDropped()
        {
            _client = CreateClient();
            _client.TrackRun("run_test");
            _client.Start();

            yield return WaitUntil(() => _activeTransport != null && _activeTransport.ConnectCount == 1, 2f);

            _activeTransport.RaiseMessage(EventsFrame(1, "run.created"));
            yield return WaitForMainThread(0.3f);
            _activeTransport.RaiseMessage(EventsFrame(1, "run.created")); // duplicate
            yield return WaitForMainThread(0.3f);
            _activeTransport.RaiseMessage(EventsFrame(2, "run.started"));
            yield return WaitForMainThread(0.3f);

            Assert.AreEqual(2, AppState.Instance.LastSequenceFor("run_test"));
        }

        private static bool FindSubscribe(string frame)
        {
            return frame != null && frame.Contains("\"kind\":\"subscribe\"");
        }

        private static IEnumerator WaitUntil(Func<bool> condition, float timeoutSeconds)
        {
            float elapsed = 0f;
            while (!condition() && elapsed < timeoutSeconds)
            {
                elapsed += Time.deltaTime;
                yield return null;
            }
        }

        private static IEnumerator WaitForMainThread(float seconds)
        {
            yield return new WaitForSeconds(seconds);
        }
    }
}
