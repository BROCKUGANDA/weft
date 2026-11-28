using System;
using System.Collections;
using System.IO;
using UnityEngine;
using Weft.Core;

namespace Weft.Data
{
    /// <summary>
    /// Offline demo event source. Reads the bundled demo mission + trace and
    /// replays the envelopes through the SAME sequence-guarded dispatch as the
    /// live stream. Every envelope is flagged <c>IsDemoSource</c>; the UI shows
    /// a persistent SIMULATION badge whenever this source is active. This is
    /// the only synthetic event path in the app.
    /// </summary>
    public sealed class DemoEventSource
    {
        private const string MissionFile = "demo-mission.json";
        private const string TraceFile = "sample-trace.json";

        private Coroutine _coroutine;
        public bool Loaded { get; private set; }
        public int EventCount { get; private set; }

        public void Start()
        {
            _coroutine = CoroutineRunner.Instance.Run(ReplayRoutine());
        }

        public void Stop()
        {
            if (_coroutine != null) CoroutineRunner.Instance.StopCoroutine(_coroutine);
            _coroutine = null;
        }

        private IEnumerator ReplayRoutine()
        {
            var trace = ReadTrace();
            if (trace == null || trace.events.Count == 0)
            {
                Debug.LogWarning("[DemoEventSource] sample-trace.json missing or empty; demo idle");
                yield break;
            }

            Loaded = true;
            EventCount = trace.events.Count;

            // Deterministic replay: 2.2 s between envelopes, frozen while
            // visual playback is frozen so the demo respects FROZEN VIEW too.
            for (int i = 0; i < trace.events.Count; i++)
            {
                float elapsed = 0f;
                while (elapsed < 2.2f)
                {
                    yield return null;
                    if (!AppState.Instance.VisualPlaybackFrozen) elapsed += Time.deltaTime;
                }

                var envelope = trace.events[i];
                envelope.IsDemoSource = true;
                var batch = new System.Collections.Generic.List<EventEnvelopeDto>(1) { envelope };
                AppState.Instance.DispatchBatch(batch);
            }
        }

        /// <summary>Loads the bundled trace; also usable by tests.</summary>
        public static ReplayTimelineDto ReadTrace()
        {
            var path = Path.Combine(Application.streamingAssetsPath, TraceFile);
            if (!File.Exists(path)) return null;
            try
            {
                var json = File.ReadAllText(path);
                if (!JsonNode.TryParse(json, out var node)) return null;
                if (node.Get("events") != null) return ReplayTimelineDto.FromJson(node);
                // Bare array form.
                var timeline = new ReplayTimelineDto();
                if (node.Kind == JsonKind.Array)
                {
                    for (int i = 0; i < node.Count; i++)
                    {
                        var envelope = EventEnvelopeDto.FromJson(node.Child(i));
                        if (envelope != null) timeline.events.Add(envelope);
                    }
                }
                return timeline;
            }
            catch (Exception)
            {
                return null;
            }
        }

        public static WorkflowGraphDto ReadDemoGraph()
        {
            var path = Path.Combine(Application.streamingAssetsPath, MissionFile);
            if (!File.Exists(path)) return null;
            try
            {
                var json = File.ReadAllText(path);
                if (!JsonNode.TryParse(json, out var node)) return null;
                var graphNode = node.Get("graph") ?? node;
                return WorkflowGraphDto.FromJson(graphNode);
            }
            catch (Exception)
            {
                return null;
            }
        }
    }
}
