using UnityEngine;
using Weft.Animation;
using Weft.Materials;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Failure fracture effect: driven only by run.failed / agent.failed
    /// events (via ExecutionAnimator). Animates the WarningFracture shader's
    /// fracture amount; fully inert under reduced motion (state still changes).
    /// </summary>
    public sealed class FractureEffect : MonoBehaviour
    {
        private Renderer _renderer;
        private MaterialPropertyBlock _block;
        private bool _active;

        private static readonly int FractureAmount = Shader.PropertyToID("_FractureAmount");

        private void Awake()
        {
            _renderer = GetComponent<Renderer>();
            if (_renderer == null) _renderer = GetComponentInChildren<Renderer>();
            _block = new MaterialPropertyBlock();
        }

        public void Trigger()
        {
            if (_active) return;
            _active = true;
            MacroTransitions.Play(WeftMacro.FailureFracture, t =>
            {
                if (_renderer == null) return;
                _renderer.GetPropertyBlock(_block);
                _block.SetFloat(FractureAmount, t);
                _renderer.SetPropertyBlock(_block);
            });
        }

        public void Reset()
        {
            _active = false;
            if (_renderer == null) return;
            _renderer.GetPropertyBlock(_block);
            _block.SetFloat(FractureAmount, 0f);
            _renderer.SetPropertyBlock(_block);
        }
    }
}
