using System;
using UnityEngine;
using Weft.Animation;
using Weft.Audio;
using Weft.Core;
using Weft.Data;
using Weft.Domain;
using Weft.Materials;
using Weft.Spatial.Interaction;
using Weft.UI;

namespace Weft.Spatial.Foundry
{
    /// <summary>
    /// An agent core: the spatial embodiment of one agent. Awakening sequence
    /// (draft → configured → validated → published) is driven by real lifecycle
    /// data from the API — the dormant state until an event says otherwise.
    /// Identity color comes from the token agent identity palette.
    /// </summary>
    public sealed class AgentCoreObject : MonoBehaviour
    {
        private AgentDto _agent;
        private Renderer _renderer;
        private InputStateMachine _state;
        private MaterialPropertyBlock _block;
        private AgentInspectorPanel _inspector;

        public AgentDto Agent => _agent;

        private static readonly int BaseColor = Shader.PropertyToID("_BaseColor");

        public static AgentCoreObject Create(Transform parent, AgentDto agent, Vector3 position)
        {
            var host = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            host.name = "agent:" + (agent != null ? agent.id : "unknown");
            host.transform.SetParent(parent, false);
            host.transform.localPosition = position;
            host.transform.localScale = new Vector3(0.3f, 0.3f, 0.3f);
            UiFactory.SetLayerSafe(host, "WeftAgent");
            var core = host.AddComponent<AgentCoreObject>();
            core.Initialize(agent);
            return core;
        }

        private void Awake()
        {
            _renderer = GetComponent<Renderer>();
            _state = new InputStateMachine();
            _block = new MaterialPropertyBlock();
        }

        public void Initialize(AgentDto agent)
        {
            _agent = agent;
            if (_renderer == null) _renderer = GetComponent<Renderer>();
            ApplyIdentityColor();
            ApplyLifecycleVisual();
        }

        private void ApplyIdentityColor()
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            var role = _agent != null ? _agent.roleTemplate : "custom";
            var color = tokens.AgentIdentityColors.TryGetValue(role, out var identity)
                ? identity
                : tokens.AgentIdentityColors.TryGetValue("custom", out var fallback) ? fallback : Color.gray;

            if (_renderer != null)
            {
                _renderer.GetPropertyBlock(_block);
                _block.SetColor(BaseColor, color);
                _renderer.SetPropertyBlock(_block);
            }
        }

        /// <summary>Lifecycle → visual: dormant until the API reports progress.</summary>
        private void ApplyLifecycleVisual()
        {
            var lifecycle = _agent != null ? _agent.lifecycleState : "draft";
            switch (lifecycle)
            {
                case "published":
                case "approved":
                    _state.Force(InputState.Idle);
                    AwakeSequence();
                    break;
                case "suspended":
                    _state.Force(InputState.Disabled);
                    if (_renderer != null)
                    {
                        _renderer.sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.ObsidianGlass);
                    }
                    break;
                default:
                    _state.Force(InputState.Idle);
                    break;
            }
        }

        /// <summary>The awakening choreography — only called from real lifecycle data.</summary>
        private void AwakeSequence()
        {
            var baseScale = transform.localScale;
            MacroTransitions.Play(WeftMacro.AgentAwakening, t =>
            {
                transform.localScale = baseScale * (0.4f + 0.6f * t);
                transform.localPosition += Vector3.up * (0.01f * Mathf.Sin(t * Mathf.PI));
            }, () => { AudioCue(WeftCue.AgentAwaken); });
        }

        private static void AudioCue(WeftCue cue)
        {
            new SpatialAudio(Spatial.Layout.ComfortSettings.Instance).Play(cue, null, false);
        }

        public void BindInspector(AgentInspectorPanel inspector)
        {
            _inspector = inspector;
            var selectable = gameObject.GetComponent<PinchSelectable>() ?? gameObject.AddComponent<PinchSelectable>();
            selectable.Selected += OnSelected;
            selectable.Caption = _agent != null ? _agent.roleTemplate : string.Empty;
        }

        private void OnSelected(PinchSelectable selectable)
        {
            if (_inspector != null) _inspector.ShowAgent(_agent);
        }
    }
}
