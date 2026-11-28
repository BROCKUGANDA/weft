using System;
using System.Collections.Generic;
using Weft.Data;
using Weft.Domain;

namespace Weft.Spatial.Replay
{
    /// <summary>
    /// Pure state reconstruction: folds event envelopes 0..k into a complete
    /// run-state snapshot. NO animation data — scrubbing always recomputes
    /// state from the recorded events (the honest replay contract).
    /// </summary>
    public sealed class RunReplayModel
    {
        public struct AgentSnapshot
        {
            public string AgentRunId;
            public AgentVisualState VisualState;
            public long Sequence;
        }

        public struct NodeSnapshot
        {
            public string NodeId;
            public AgentVisualState VisualState;
            public long Sequence;
        }

        public struct EdgeSnapshot
        {
            public string EdgeId;
            public int TraversalCount;
            public FilamentType LastFilament;
        }

        public WeftRunState RunState;
        public long Sequence;

        public readonly Dictionary<string, AgentSnapshot> Agents = new Dictionary<string, AgentSnapshot>(8, StringComparer.Ordinal);
        public readonly Dictionary<string, NodeSnapshot> Nodes = new Dictionary<string, NodeSnapshot>(16, StringComparer.Ordinal);
        public readonly Dictionary<string, EdgeSnapshot> Edges = new Dictionary<string, EdgeSnapshot>(16, StringComparer.Ordinal);
        public readonly List<string> ApprovalIds = new List<string>(4);

        public void Reset()
        {
            RunState = WeftRunState.Queued;
            Sequence = 0;
            Agents.Clear();
            Nodes.Clear();
            Edges.Clear();
            ApprovalIds.Clear();
        }

        /// <summary>Applies one envelope in sequence order (call 0..k in order).</summary>
        public void Apply(EventEnvelopeDto envelope)
        {
            if (envelope == null || string.IsNullOrEmpty(envelope.type)) return;
            Sequence = envelope.sequence;

            if (envelope.type.StartsWith("run.", StringComparison.Ordinal))
            {
                RunState = RunStates.Parse(envelope.type.Substring(4));
            }

            if (VisualStateMapper.TryGetVisualState(envelope.type, out var visualState))
            {
                if (!string.IsNullOrEmpty(envelope.agentRunId) || !string.IsNullOrEmpty(envelope.toolRunId))
                {
                    var key = envelope.agentRunId ?? envelope.toolRunId;
                    Agents[key] = new AgentSnapshot
                    {
                        AgentRunId = key,
                        VisualState = visualState,
                        Sequence = envelope.sequence
                    };
                }
                if (!string.IsNullOrEmpty(envelope.nodeId))
                {
                    Nodes[envelope.nodeId] = new NodeSnapshot
                    {
                        NodeId = envelope.nodeId,
                        VisualState = visualState,
                        Sequence = envelope.sequence
                    };
                }
            }

            if (VisualStateMapper.TryGetFilament(envelope.type, out var filament) && filament != FilamentType.None)
            {
                var edgeKey = envelope.edgeId ?? envelope.nodeId ?? envelope.runId;
                if (!string.IsNullOrEmpty(edgeKey))
                {
                    if (Edges.TryGetValue(edgeKey, out var existing))
                    {
                        existing.TraversalCount++;
                        existing.LastFilament = filament;
                        Edges[edgeKey] = existing;
                    }
                    else
                    {
                        Edges[edgeKey] = new EdgeSnapshot
                        {
                            EdgeId = edgeKey,
                            TraversalCount = 1,
                            LastFilament = filament
                        };
                    }
                }
            }

            if (envelope.type == "approval.requested" && !ApprovalIds.Contains(envelope.eventId))
            {
                ApprovalIds.Add(envelope.eventId);
            }
        }

        /// <summary>Rebuilds the model by folding events 0..targetSequence.</summary>
        public static RunReplayModel Fold(IReadOnlyList<EventEnvelopeDto> events, long targetSequence)
        {
            var model = new RunReplayModel();
            if (events == null) return model;
            for (int i = 0; i < events.Count; i++)
            {
                var envelope = events[i];
                if (envelope == null) continue;
                if (envelope.sequence > targetSequence) break;
                model.Apply(envelope);
            }
            return model;
        }
    }

    /// <summary>
    /// Renders a RunReplayModel onto spatial objects (Theatre-like layout).
    /// Deterministic: identical model ⇒ identical visuals.
    /// </summary>
    public sealed class ReplayReconstructor : MonoBehaviour
    {
        private readonly Dictionary<string, GameObject> _agentObjects =
            new Dictionary<string, GameObject>(8, StringComparer.Ordinal);
        private readonly Dictionary<string, GameObject> _nodeObjects =
            new Dictionary<string, GameObject>(16, StringComparer.Ordinal);

        public void RegisterAgent(string agentRunId, GameObject core) =>
            _agentObjects[agentRunId] = core;

        public void RegisterNode(string nodeId, GameObject nodeObject) =>
            _nodeObjects[nodeId] = nodeObject;

        /// <summary>Applies a folded model to the registered objects.</summary>
        public void Render(RunReplayModel model)
        {
            if (model == null) return;
            foreach (var pair in model.Agents)
            {
                if (_agentObjects.TryGetValue(pair.Key, out var core) && core != null)
                {
                    Weft.Spatial.Theatre.ExecutionAnimator.AnimateCore(core, pair.Value.VisualState);
                }
            }
            foreach (var pair in model.Nodes)
            {
                if (_nodeObjects.TryGetValue(pair.Key, out var nodeObject) && nodeObject != null)
                {
                    Weft.Spatial.Theatre.ExecutionAnimator.AnimateCore(nodeObject, pair.Value.VisualState);
                }
            }
        }
    }
}
