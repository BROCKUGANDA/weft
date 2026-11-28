using UnityEngine;
using Weft.Data;
using Weft.Materials;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Result marker: appears at the end node only when run.completed carries a
    /// real result reference (payloadRef). No fake completion badges.
    /// </summary>
    public sealed class ResultMarker : MonoBehaviour
    {
        private Renderer _renderer;
        private UI.GlyphSprite _glyph;

        private void Awake()
        {
            _renderer = GetComponent<Renderer>();
            gameObject.SetActive(false);
        }

        public void Show(EventEnvelopeDto envelope)
        {
            if (_renderer == null) _renderer = GetComponent<Renderer>();
            if (_renderer != null)
            {
                _renderer.sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.CeramicPearl);
            }
            // Label shows the payload reference when present (never inlined data).
            var label = GetComponentInChildren<TMPro.TextMeshProUGUI>();
            if (label != null)
            {
                label.SetText(!string.IsNullOrEmpty(envelope.payloadRef)
                    ? "Result · " + envelope.payloadRef
                    : "Run completed");
            }
            gameObject.SetActive(true);
        }

        public void Hide()
        {
            gameObject.SetActive(false);
        }
    }
}
