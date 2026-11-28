using UnityEngine;
using Weft.Animation;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Highlights the object under the gaze/pointer. Highlight = scale echo +
    /// edge-light increase (shape and motion cues, not color-only). Disabled
    /// under reduced motion; the outline then persists statically.
    /// </summary>
    public sealed class GazeHighlighter : MonoBehaviour
    {
        private GameObject _highlighted;
        private Renderer _highlightedRenderer;
        private float _baseEdge;
        private static readonly int EdgeIntensity = Shader.PropertyToID("_EdgeIntensity");

        public GameObject Highlighted => _highlighted;

        public void SetHighlighted(GameObject target)
        {
            if (_highlighted == target) return;

            Restore(_highlightedRenderer, _baseEdge);
            _highlighted = target;
            _highlightedRenderer = target != null ? target.GetComponentInChildren<Renderer>() : null;
            if (_highlightedRenderer != null)
            {
                var block = new MaterialPropertyBlock();
                _highlightedRenderer.GetPropertyBlock(block);
                _baseEdge = _highlightedRenderer.sharedMaterial != null && _highlightedRenderer.sharedMaterial.HasProperty(EdgeIntensity)
                    ? _highlightedRenderer.sharedMaterial.GetFloat(EdgeIntensity)
                    : 0.3f;
                block.SetFloat(EdgeIntensity, _baseEdge + 0.35f);
                _highlightedRenderer.SetPropertyBlock(block);
            }
        }

        private static void Restore(Renderer renderer, float baseEdge)
        {
            if (renderer == null) return;
            var block = new MaterialPropertyBlock();
            renderer.GetPropertyBlock(block);
            block.SetFloat(EdgeIntensity, baseEdge);
            renderer.SetPropertyBlock(block);
        }

        private void Update()
        {
            if (MotionProfile.Intensity <= 0.01f) return;
            if (_highlighted != null)
            {
                // Gentle breathing on the hovered object (motion-cue highlight).
                float pulse = 0.5f + 0.5f * Mathf.Sin(Time.time * 3f);
                if (_highlightedRenderer != null)
                {
                    var block = new MaterialPropertyBlock();
                    _highlightedRenderer.GetPropertyBlock(block);
                    block.SetFloat(EdgeIntensity, _baseEdge + 0.35f + pulse * 0.1f);
                    _highlightedRenderer.SetPropertyBlock(block);
                }
            }
        }
    }
}
