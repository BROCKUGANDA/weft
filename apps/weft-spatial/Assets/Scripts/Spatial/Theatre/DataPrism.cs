using UnityEngine;
using Weft.Animation;
using Weft.Materials;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Data prism: the payload hub at the centre of the Theatre. Pulses when a
    /// payload.created event arrives (real event); tint escalates on
    /// budget/policy events from the platform scope.
    /// </summary>
    public sealed class DataPrism : MonoBehaviour
    {
        private Renderer _renderer;
        private MaterialPropertyBlock _block;
        private static readonly int BaseColor = Shader.PropertyToID("_BaseColor");

        private void Awake()
        {
            _renderer = GetComponent<Renderer>();
            if (_renderer == null) _renderer = GetComponentInChildren<Renderer>();
            _block = new MaterialPropertyBlock();
        }

        public void Pulse()
        {
            var scale = transform.localScale;
            MacroTransitions.Play(WeftMacro.EvaluationResonance, t =>
            {
                transform.localScale = scale * (1f + 0.08f * Mathf.Sin(t * Mathf.PI * 2f));
            });
        }

        public void SetWarning(bool on)
        {
            Tint(on ? WeftMaterial.WarningFracture : WeftMaterial.HolographicMesh);
        }

        public void SetExceeded(bool on)
        {
            if (on) Tint(WeftMaterial.WarningFracture);
        }

        public void SetBlocked(bool on)
        {
            if (on) Tint(WeftMaterial.WarningFracture);
        }

        private void Tint(WeftMaterial material)
        {
            if (_renderer == null) return;
            var theme = ThemeManager.Instance.Active;
            _renderer.GetPropertyBlock(_block);
            if (theme != null)
            {
                _block.SetColor(BaseColor, material == WeftMaterial.WarningFracture ? theme.critical : theme.accentSecondary);
            }
            _renderer.SetPropertyBlock(_block);
        }
    }
}
