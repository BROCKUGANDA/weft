using System;
using System.Collections.Generic;
using UnityEngine;
using Weft.Animation;
using Weft.Core;
using Weft.Data;
using Weft.Domain;
using Weft.Materials;
using Weft.Spatial.Loom;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Renders execution filaments between graph objects. Filaments are pooled;
    /// every spawn is a real envelope binding (VisualStateMapper) — never a
    /// timer or a loop. FiberLight flow freezes with FROZEN VIEW.
    /// </summary>
    public sealed class FilamentRenderer : MonoBehaviour
    {
        private struct FilamentKey : IEquatable<FilamentKey>
        {
            public FilamentType Type;
            public string FromId;
            public string ToId;

            public bool Equals(FilamentKey other)
            {
                return Type == other.Type &&
                       string.Equals(FromId, other.FromId, StringComparison.Ordinal) &&
                       string.Equals(ToId, other.ToId, StringComparison.Ordinal);
            }
        }

        private readonly Dictionary<FilamentKey, GameObject> _live =
            new Dictionary<FilamentKey, GameObject>(32);
        private readonly Stack<GameObject> _pool = new Stack<GameObject>(16);
        private readonly Dictionary<FilamentType, Color> _colors = new Dictionary<FilamentType, Color>(8);

        private bool _frozen;
        private float _lastFlowUpdate;

        private void Awake()
        {
            _live = new Dictionary<FilamentKey, GameObject>(32);
        }

        private void OnEnable()
        {
            if (ThemeManager.HasInstance) ThemeManager.Instance.ThemeChanged += OnThemeChanged;
            OnThemeChanged(ThemeManager.Instance.Active);
        }

        private void OnDisable()
        {
            if (ThemeManager.HasInstance) ThemeManager.Instance.ThemeChanged -= OnThemeChanged;
        }

        private void OnThemeChanged(ThemeSpec theme)
        {
            if (theme == null) return;
            _colors[FilamentType.Control] = theme.accentSecondary;
            _colors[FilamentType.Data] = theme.accent;
            _colors[FilamentType.Approval] = theme.blocked;
            _colors[FilamentType.Error] = theme.critical;
            _colors[FilamentType.Retry] = theme.warning;
            _colors[FilamentType.Result] = theme.success;
        }

        /// <summary>Binds an envelope to a filament exactly as VISUAL_BINDINGS defines.</summary>
        public void Bind(EventEnvelopeDto envelope, Vector3 from, Vector3 to)
        {
            if (envelope == null) return;
            if (!VisualStateMapper.TryGetFilament(envelope.type, out var filament) || filament == FilamentType.None)
            {
                return; // unbound event: no filament, by design
            }
            Show(filament, envelope.nodeId ?? string.Empty, envelope.edgeId ?? envelope.agentRunId ?? string.Empty, from, to);
        }

        public void Show(FilamentType type, string fromId, string toId, Vector3 from, Vector3 to)
        {
            var key = new FilamentKey { Type = type, FromId = fromId, ToId = toId };
            if (_live.TryGetValue(key, out var existing) && existing != null)
            {
                UpdateEndpoints(existing, from, to);
                return;
            }

            var filament = Rent();
            if (filament == null) return;
            filament.name = "filament:" + type + ":" + fromId + ":" + toId;
            _live[key] = filament;

            var renderer = filament.GetComponent<Renderer>();
            if (renderer != null && _colors.TryGetValue(type, out var color))
            {
                var block = new MaterialPropertyBlock();
                renderer.GetPropertyBlock(block);
                block.SetColor("_BaseColor", color);
                renderer.SetPropertyBlock(block);
            }

            UpdateEndpoints(filament, from, to);
            filament.SetActive(true);
        }

        public void Clear()
        {
            foreach (var pair in _live)
            {
                if (pair.Value != null)
                {
                    pair.Value.SetActive(false);
                    _pool.Push(pair.Value);
                }
            }
            _live.Clear();
        }

        /// <summary>FROZEN VIEW: flow speed zero while visuals are paused.</summary>
        private void Update()
        {
            bool frozen = AppState.Instance.VisualPlaybackFrozen;
            if (frozen == _frozen) return;
            _frozen = frozen;

            foreach (var pair in _live)
            {
                var go = pair.Value;
                if (go == null) continue;
                var renderer = go.GetComponent<Renderer>();
                if (renderer == null) continue;
                var block = new MaterialPropertyBlock();
                renderer.GetPropertyBlock(block);
                block.SetFloat("_FlowSpeed", frozen ? 0f : 1.2f);
                renderer.SetPropertyBlock(block);
            }
        }

        private void UpdateEndpoints(GameObject filament, Vector3 from, Vector3 to)
        {
            var transform = filament.transform;
            var delta = to - from;
            var length = delta.magnitude;
            if (length < 1e-4f) return;

            transform.position = (from + to) * 0.5f;
            transform.rotation = Quaternion.LookRotation(delta.normalized, Vector3.up) * Quaternion.Euler(90f, 0f, 0f);
            transform.localScale = new Vector3(0.015f, length, 0.015f);
        }

        private GameObject Rent()
        {
            if (_pool.Count > 0)
            {
                var pooled = _pool.Pop();
                return pooled;
            }
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            UiFactory.SetLayerSafe(go, "WeftFilament");
            Destroy(go.GetComponent<Collider>());
            go.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.FiberLight);
            return go;
        }
    }
}
