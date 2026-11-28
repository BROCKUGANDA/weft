using System;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Replay
{
    /// <summary>
    /// The Replay Chamber: loads a run's recorded event history
    /// (GET /replays/{runId} + /runs/{runId}/events), presents the scrubber and
    /// the branch runner. Reconstruction is always event-folded.
    /// </summary>
    public sealed class ReplayChamber : MonoBehaviour
    {
        private ReplayTimelineDto _timeline;
        private ReplayReconstructor _reconstructor;
        private ReplayScrubber _scrubber;
        private BranchRunner _branchRunner;
        private string _runId = string.Empty;

        public bool Loaded { get; private set; }

        private void Start()
        {
            _reconstructor = gameObject.GetComponent<ReplayReconstructor>() ?? gameObject.AddComponent<ReplayReconstructor>();
            _branchRunner = gameObject.GetComponent<BranchRunner>() ?? gameObject.AddComponent<BranchRunner>();

            var scrubberHost = new GameObject("ReplayScrubberHost");
            scrubberHost.transform.SetParent(Camera.main != null ? Camera.main.transform : transform, false);
            scrubberHost.transform.localPosition = new Vector3(0f, -0.3f, 1.0f);
            _scrubber = scrubberHost.AddComponent<ReplayScrubber>();
            _scrubber.Build();
            _scrubber.ScrubbedTo += OnScrubbedTo;

            if (ServiceLocator.TryGet<Config>(out var config) && !config.DemoMode)
            {
                StartCoroutine(LoadFromApi());
            }
            else
            {
                LoadFromDemo();
            }
        }

        public void BindRun(string runId)
        {
            _runId = runId ?? string.Empty;
        }

        private void LoadFromDemo()
        {
            var trace = DemoEventSource.ReadTrace();
            if (trace == null || trace.events.Count == 0)
            {
                EmptyState.ShowIn(null, "No recorded events found. Run a mission first, or check StreamingAssets.");
                return;
            }
            ApplyTimeline(trace);
        }

        private System.Collections.IEnumerator LoadFromApi()
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) yield break;

            var task = api.GetAsync("/runs");
            while (!task.IsCompleted) yield return null;
            if (!task.Result.Ok || task.Result.Body == null)
            {
                ErrorScreen.Show("WEFT-RUN-002", "Run history unavailable: " +
                    (task.Result.Error != null ? task.Result.Error.Message : "transport"), null);
                yield break;
            }

            var entries = task.Result.Body.Get("entries") ?? task.Result.Body;
            if (entries.Kind != JsonKind.Array || entries.Count == 0)
            {
                EmptyState.ShowIn(null, "No runs recorded yet.");
                yield break;
            }

            var runId = entries.Child(0)?.Str("id");
            if (string.IsNullOrEmpty(runId)) yield break;
            BindRun(runId);

            var eventsTask = api.GetAsync("/runs/" + runId + "/events");
            while (!eventsTask.IsCompleted) yield return null;
            if (!eventsTask.Result.Ok || eventsTask.Result.Body == null) yield break;

            var timeline = ReplayTimelineDto.FromJson(eventsTask.Result.Body);
            if (timeline.events.Count == 0)
            {
                // Bare-array events response.
                var body = eventsTask.Result.Body;
                var arr = body.Get("entries") ?? body;
                if (arr.Kind == JsonKind.Array)
                {
                    for (int i = 0; i < arr.Count; i++)
                    {
                        var envelope = EventEnvelopeDto.FromJson(arr.Child(i));
                        if (envelope != null) timeline.events.Add(envelope);
                    }
                }
            }
            ApplyTimeline(timeline);
        }

        private void ApplyTimeline(ReplayTimelineDto timeline)
        {
            _timeline = timeline;
            _scrubber.Load(timeline.events);
            Loaded = true;

            // Initial reconstruction at the final sequence (real fold, not a snapshot image).
            var model = RunReplayModel.Fold(timeline.events, timeline.lastSequence);
            _reconstructor.Render(model);
        }

        private void OnScrubbedTo(long targetSequence)
        {
            if (_timeline == null || _reconstructor == null) return;
            var model = RunReplayModel.Fold(_timeline.events, targetSequence);
            _reconstructor.Render(model);
        }

        private void OnDestroy()
        {
            if (_scrubber != null) _scrubber.ScrubbedTo -= OnScrubbedTo;
        }
    }
}
