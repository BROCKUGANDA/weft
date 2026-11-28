using System;
using System.Collections.Generic;
using UnityEngine;
using Weft.Animation;
using Weft.Core;
using Weft.Data;
using Weft.Domain;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Applies event envelopes to spatial objects. The single place where
    /// backend execution state becomes visual state — always through
    /// VisualStateMapper (VISUAL_BINDINGS). Playback freeze (FROZEN VIEW)
    /// pauses application; envelopes continue to be counted so unfreezing
    /// catches up honestly (no activity is invented while frozen).
    /// </summary>
    public sealed class ExecutionAnimator : MonoBehaviour
    {
        private readonly Dictionary<string, GameObject> _agentCores =
            new Dictionary<string, GameObject>(16, StringComparer.Ordinal);
        private readonly Dictionary<string, GameObject> _nodeObjects =
            new Dictionary<string, GameObject>(32, StringComparer.Ordinal);
        private readonly List<EventEnvelopeDto> _pendingWhileFrozen = new List<EventEnvelopeDto>(64);

        private FilamentRenderer _filaments;
        private FractureEffect _fracture;
        private ResultMarker _resultMarker;
        private DataPrism _dataPrism;

        public int PendingWhileFrozen => _pendingWhileFrozen.Count;
        public bool Frozen => AppState.Instance.VisualPlaybackFrozen;

        public event Action<EventEnvelopeDto> ApprovalRequested;
        public event Action<string, WeftRunState> RunStateChanged;

        private void OnEnable()
        {
            AppState.Instance.EventReceived += OnEvent;
        }

        private void OnDisable()
        {
            AppState.Instance.EventReceived -= OnEvent;
        }

        public void Bind(FilamentRenderer filaments, FractureEffect fracture, ResultMarker resultMarker, DataPrism dataPrism)
        {
            _filaments = filaments;
            _fracture = fracture;
            _resultMarker = resultMarker;
            _dataPrism = dataPrism;
        }

        public void RegisterAgentCore(string agentRunId, GameObject core)
        {
            if (!string.IsNullOrEmpty(agentRunId) && core != null) _agentCores[agentRunId] = core;
        }

        public void RegisterNodeObject(string nodeId, GameObject nodeObject)
        {
            if (!string.IsNullOrEmpty(nodeId) && nodeObject != null) _nodeObjects[nodeId] = nodeObject;
        }

        private void OnEvent(EventEnvelopeDto envelope)
        {
            if (envelope == null) return;

            if (Frozen)
            {
                // Held, not dropped: unfreezing replays the held envelopes in
                // order — the visualization catches up to real backend state.
                _pendingWhileFrozen.Add(envelope);
                return;
            }

            Apply(envelope);
        }

        /// <summary>Unfreeze: apply held envelopes in order.</summary>
        public void CatchUp()
        {
            for (int i = 0; i < _pendingWhileFrozen.Count; i++)
            {
                Apply(_pendingWhileFrozen[i]);
            }
            _pendingWhileFrozen.Clear();
        }

        private void Apply(EventEnvelopeDto envelope)
        {
            switch (VisualStateMapper.ScopeOf(envelope.type))
            {
                case EventScope.AgentRun:
                    ApplyAgentState(envelope);
                    break;
                case EventScope.ToolRun:
                    ApplyAgentState(envelope); // tool runs ride the owning core
                    break;
                case EventScope.Node:
                    ApplyNodeState(envelope);
                    break;
                case EventScope.Edge:
                    TraverseEdge(envelope);
                    break;
                case EventScope.Run:
                    ApplyRunState(envelope);
                    break;
                case EventScope.Approval:
                    ApplyApproval(envelope);
                    break;
                default:
                    // platform events (budget/policy/connector) tint the prism
                    ApplyPlatformEvent(envelope);
                    break;
            }
        }

        private void ApplyAgentState(EventEnvelopeDto envelope)
        {
            var key = envelope.agentRunId ?? envelope.toolRunId ?? envelope.nodeId;
            if (key == null || !_agentCores.TryGetValue(key, out var core) || core == null) return;

            if (VisualStateMapper.TryGetVisualState(envelope.type, out var state))
            {
                AnimateCore(core, state);
            }
        }

        internal static void AnimateCore(GameObject core, AgentVisualState state)
        {
            var renderer = core.GetComponent<Renderer>();
            var theme = ThemeManager.Instance.Active;
            if (renderer != null && theme != null)
            {
                var block = new MaterialPropertyBlock();
                renderer.GetPropertyBlock(block);
                block.SetColor("_BaseColor", StateColor(theme, state));
                renderer.SetPropertyBlock(block);
            }

            switch (state)
            {
                case AgentVisualState.Preparing:
                    // Agent awakening: rise + settle (real event: agent.started).
                    var basePosition = core.transform.localPosition;
                    MacroTransitions.Play(WeftMacro.AgentAwakening, t =>
                    {
                        core.transform.localPosition = basePosition + Vector3.up * (0.08f * Mathf.Sin(t * Mathf.PI));
                    });
                    break;
                case AgentVisualState.Failure:
                    if (core.GetComponent<FractureEffect>() != null)
                    {
                        core.GetComponent<FractureEffect>().Trigger();
                    }
                    break;
                case AgentVisualState.Success:
                    var scale = core.transform.localScale;
                    MacroTransitions.Play(WeftMacro.EvaluationResonance, t =>
                    {
                        core.transform.localScale = scale * (1f + 0.05f * Mathf.Sin(t * Mathf.PI * 2f));
                    });
                    break;
            }
        }

        private static Color StateColor(ThemeSpec theme, AgentVisualState state)
        {
            switch (state)
            {
                case AgentVisualState.Preparing: return theme.pending;
                case AgentVisualState.Thinking: return theme.accent;
                case AgentVisualState.ToolExecution: return theme.accentSecondary;
                case AgentVisualState.Verification: return theme.blocked;
                case AgentVisualState.Success: return theme.success;
                case AgentVisualState.Warning: return theme.warning;
                case AgentVisualState.Failure: return theme.critical;
                case AgentVisualState.Cancelled: return theme.offline;
                default: return theme.unknown;
            }
        }

        private void ApplyNodeState(EventEnvelopeDto envelope)
        {
            if (envelope.nodeId == null || !_nodeObjects.TryGetValue(envelope.nodeId, out var nodeObject) || nodeObject == null)
            {
                return;
            }
            if (VisualStateMapper.TryGetVisualState(envelope.type, out var state))
            {
                AnimateCore(nodeObject, state);
            }
        }

        private void TraverseEdge(EventEnvelopeDto envelope)
        {
            if (_filaments == null || envelope.nodeId == null) return;
            if (_nodeObjects.TryGetValue(envelope.nodeId, out var from) && from != null)
            {
                _filaments.Show(FilamentType.Data, envelope.nodeId, envelope.edgeId ?? string.Empty,
                    from.transform.position, transform.position);
            }
        }

        private void ApplyRunState(EventEnvelopeDto envelope)
        {
            var runState = RunStates.Parse(envelope.type.Replace("run.", string.Empty));
            var handler = RunStateChanged;
            if (handler != null) handler(envelope.runId, runState);

            switch (envelope.type)
            {
                case "run.started":
                    // Execution ignition: light the control filaments from the run origin.
                    MacroTransitions.Play(WeftMacro.ExecutionIgnition, t =>
                    {
                        if (_filaments != null) _filaments.transform.localScale = Vector3.one * (0.6f + 0.4f * t);
                    });
                    break;
                case "run.failed":
                case "run.expired":
                    if (_fracture != null) _fracture.Trigger();
                    break;
                case "run.completed":
                    if (_resultMarker != null) _resultMarker.Show(envelope);
                    break;
            }
        }

        private void ApplyApproval(EventEnvelopeDto envelope)
        {
            if (envelope.type == "approval.requested")
            {
                var handler = ApprovalRequested;
                if (handler != null) handler(envelope);
            }
        }

        private void ApplyPlatformEvent(EventEnvelopeDto envelope)
        {
            if (_dataPrism == null) return;
            if (envelope.type == "budget.warning") _dataPrism.SetWarning(true);
            if (envelope.type == "budget.exceeded") _dataPrism.SetExceeded(true);
            if (envelope.type == "policy.blocked") _dataPrism.SetBlocked(true);
            if (envelope.payloadRef != null) _dataPrism.Pulse();
        }
    }
}
