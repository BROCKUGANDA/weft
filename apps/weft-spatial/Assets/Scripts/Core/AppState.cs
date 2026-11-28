using System;
using System.Collections.Generic;
using Weft.Data;

namespace Weft.Core
{
    /// <summary>
    /// The single mutable session model. UI and spatial systems subscribe to the
    /// event bus; nothing else in the app mutates run state except envelopes
    /// arriving through <see cref="ExecutionEventBus.Dispatch"/> — which enforces
    /// the per-run sequence rules from @weft/event-protocol.
    /// </summary>
    public sealed class AppState
    {
        public static readonly AppState Instance = new AppState();

        /// <summary>True while spatial playback is paused. Backend events keep
        /// flowing; visuals freeze and a FROZEN VIEW indicator is shown.</summary>
        public bool VisualPlaybackFrozen { get; set; }

        /// <summary>Set once a run is actually live (run.started received).</summary>
        public string ActiveRunId { get; private set; }

        /// <summary>Explicit flag from Config, mirrored for UI. Simulation mode
        /// (streaming-assets demo) must always be labelled in the UI.</summary>
        public bool SimulationLabelVisible { get; set; }

        public string SimulatedSourceLabel { get; set; }

        private readonly HashSet<string> _subscribedRunIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly Dictionary<string, long> _lastSequenceByRun = new Dictionary<string, long>(StringComparer.Ordinal);

        public event Action<EventEnvelopeDto> EventReceived;

        public void TrackSubscribedRun(string runId)
        {
            if (!string.IsNullOrEmpty(runId)) _subscribedRunIds.Add(runId);
        }

        public bool IsSubscribed(string runId) =>
            !string.IsNullOrEmpty(runId) && _subscribedRunIds.Contains(runId);

        /// <summary>
        /// Sequence guard mirroring <c>isNextSequence</c>. Returns the accepted
        /// envelopes (in order) from a batch, dropping duplicates and reporting
        /// gaps so the caller can resubscribe with the last acked sequence.
        /// </summary>
        public DispatchResult DispatchBatch(IReadOnlyList<EventEnvelopeDto> events)
        {
            var result = new DispatchResult();
            if (events == null) return result;

            for (int i = 0; i < events.Count; i++)
            {
                var envelope = events[i];
                if (envelope == null || string.IsNullOrEmpty(envelope.runId)) continue;

                if (_lastSequenceByRun.TryGetValue(envelope.runId, out var last))
                {
                    if (envelope.sequence <= last)
                    {
                        result.Duplicates++;
                        continue; // duplicate or out-of-order: drop
                    }
                    if (envelope.sequence > last + 1)
                    {
                        result.GapDetected = true;
                        result.LastAckedSequence = last;
                        // Stop here; the transport must replay from lastAck+1.
                        break;
                    }
                }

                _lastSequenceByRun[envelope.runId] = envelope.sequence;
                result.Accepted++;
                result.LastAckedSequence = envelope.sequence;
                result.LastRunId = envelope.runId;
                result.AcceptedEvents.Add(envelope);

                if (envelope.type == "run.started") ActiveRunId = envelope.runId;

                var handler = EventReceived;
                if (handler != null) handler(envelope);
            }
            return result;
        }

        public long LastSequenceFor(string runId)
        {
            return _lastSequenceByRun.TryGetValue(runId, out var value) ? value : 0;
        }

        public void ResetForTests()
        {
            _subscribedRunIds.Clear();
            _lastSequenceByRun.Clear();
            ActiveRunId = null;
            VisualPlaybackFrozen = false;
        }
    }

    public sealed class DispatchResult
    {
        public int Accepted;
        public int Duplicates;
        public bool GapDetected;
        public long LastAckedSequence;
        public string LastRunId;
        /// <summary>Exactly the envelopes the guard accepted, in order.</summary>
        public readonly List<EventEnvelopeDto> AcceptedEvents = new List<EventEnvelopeDto>(16);
    }
}
