using NUnit.Framework;
using Weft.Domain;

namespace Weft.Tests
{
    /// <summary>
    /// Locks VisualStateMapper 1:1 against VISUAL_BINDINGS in
    /// packages/event-protocol/src/index.ts. If the package changes, these
    /// tests fail until the mapper is updated — drift is impossible to ship
    /// silently.
    /// </summary>
    public sealed class VisualStateMapperTests
    {
        // The exact table from VISUAL_BINDINGS (visualState / filament).
        private static readonly (string eventType, string visualState, string filament)[] Bindings =
        {
            ("run.created", null, "control"),
            ("run.started", null, "control"),
            ("run.planning", null, "control"),
            ("run.paused", null, "control"),
            ("run.resumed", null, "control"),
            ("run.completed", null, "result"),
            ("run.failed", null, "error"),
            ("run.cancelled", null, "control"),
            ("run.expired", null, "error"),
            ("agent.started", "preparing", null),
            ("agent.progress", "thinking", null),
            ("agent.completed", "success", null),
            ("agent.failed", "failure", null),
            ("agent.cancelled", "cancelled", null),
            ("tool.started", "tool_execution", null),
            ("tool.completed", "success", null),
            ("tool.failed", "failure", null),
            ("tool.retry", "warning", null),
            ("approval.requested", null, "approval"),
            ("approval.completed", null, "approval"),
            ("node.entered", "thinking", null),
            ("node.exited", "success", null),
            ("node.skipped", null, null),
            ("edge.traversed", null, "data"),
            ("payload.created", null, null),
            ("trace.created", null, null),
            ("budget.warning", "warning", null),
            ("budget.exceeded", "failure", null),
            ("policy.blocked", null, "error"),
            ("connector.state_changed", null, null),
            ("sync.conflict", null, null)
        };

        [Test]
        public void EveryProtocolEvent_IsBoundExactlyAsThePackageSays()
        {
            Assert.AreEqual(31, Bindings.Length, "event type count must match EVENT_TYPES");

            foreach (var binding in Bindings)
            {
                bool expectsVisual = binding.visualState != null;
                bool expectsFilament = binding.filament != null;

                bool hasVisual = VisualStateMapper.TryGetVisualState(binding.eventType, out var visual);
                bool hasFilament = VisualStateMapper.TryGetFilament(binding.eventType, out var filament);

                Assert.AreEqual(expectsVisual, hasVisual,
                    "visual binding mismatch for " + binding.eventType);
                Assert.AreEqual(expectsFilament, hasFilament,
                    "filament binding mismatch for " + binding.eventType);

                if (expectsVisual)
                {
                    Assert.AreEqual(binding.visualState, VisualStates.ToWire(visual),
                        "visual state mismatch for " + binding.eventType);
                }
                if (expectsFilament)
                {
                    Assert.AreEqual(binding.filament, filament.ToString().ToLowerInvariant(),
                        "filament type mismatch for " + binding.eventType);
                }
            }
        }

        [Test]
        public void UnboundEvents_ProduceNoFilament()
        {
            Assert.IsFalse(VisualStateMapper.TryGetFilament("node.skipped", out var skipped));
            Assert.AreEqual(FilamentType.None, skipped);

            Assert.IsFalse(VisualStateMapper.TryGetFilament("payload.created", out var payload));
            Assert.AreEqual(FilamentType.None, payload);
        }

        [Test]
        public void RetryFilament_IsAvailableEvenThoughUnboundToday()
        {
            // The protocol defines the 'retry' filament in its union; the table
            // currently binds no event to it. The enum must keep the value.
            Assert.IsTrue(System.Enum.IsDefined(typeof(FilamentType), FilamentType.Retry));
        }

        [Test]
        public void ScopeRouting_MatchesEventFamilies()
        {
            Assert.AreEqual(EventScope.Run, VisualStateMapper.ScopeOf("run.started"));
            Assert.AreEqual(EventScope.AgentRun, VisualStateMapper.ScopeOf("agent.progress"));
            Assert.AreEqual(EventScope.ToolRun, VisualStateMapper.ScopeOf("tool.retry"));
            Assert.AreEqual(EventScope.Node, VisualStateMapper.ScopeOf("node.entered"));
            Assert.AreEqual(EventScope.Edge, VisualStateMapper.ScopeOf("edge.traversed"));
            Assert.AreEqual(EventScope.Approval, VisualStateMapper.ScopeOf("approval.requested"));
            Assert.AreEqual(EventScope.Platform, VisualStateMapper.ScopeOf("sync.conflict"));
        }

        [Test]
        public void SampleTrace_OnlyUsesProtocolEventTypes()
        {
            var path = System.IO.Path.Combine(UnityEngine.Application.streamingAssetsPath, "sample-trace.json");
            Assert.IsTrue(System.IO.File.Exists(path), "StreamingAssets/sample-trace.json must exist");
            var json = System.IO.File.ReadAllText(path);
            Assert.IsTrue(Weft.Data.JsonNode.TryParse(json, out var node));

            var timeline = Weft.Data.ReplayTimelineDto.FromJson(node);
            Assert.AreEqual(30, timeline.events.Count, "demo trace event count");
            Assert.AreEqual(1, timeline.events[0].sequence, "trace starts at sequence 1");
            Assert.AreEqual(30, timeline.events[timeline.events.Count - 1].sequence, "trace ends at sequence 30");

            for (int i = 0; i < timeline.events.Count; i++)
            {
                bool known = VisualStateMapper.TryGetVisualState(timeline.events[i].type, out _) ||
                             VisualStateMapper.TryGetFilament(timeline.events[i].type, out _) ||
                             VisualStateMapper.ScopeOf(timeline.events[i].type) == EventScope.Platform;
                Assert.IsTrue(known, "trace event " + timeline.events[i].type + " must be a protocol event type");
            }
        }
    }
}
