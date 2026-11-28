using UnityEngine;
using TMPro;

namespace Weft.UI
{
    /// <summary>
    /// Status pill: text label + shape change + color, never color alone.
    /// Roles use the theme's status palette (success/warning/critical/pending/
    /// blocked/offline/unknown) which map to semantic states.
    /// </summary>
    public sealed class StatusPill : MonoBehaviour
    {
        private TMP_Text _label;
        private Image _backing;
        private GameObject _shapeMarker;

        public static StatusPill Create(Transform parent, string name, string label, string role)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var pill = host.AddComponent<StatusPill>();
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = new Vector2(200f, 34f);

            pill._backing = UiFactory.Backing(host.transform, "PillBacking", Vector2.zero, rect.sizeDelta,
                ThemeManager.Instance.PanelMaterial).GetComponent<Image>();

            pill._shapeMarker = new GameObject("ShapeMarker", typeof(RectTransform), typeof(Image));
            pill._shapeMarker.transform.SetParent(host.transform, false);
            var shapeRect = (RectTransform)pill._shapeMarker.transform;
            shapeRect.sizeDelta = new Vector2(12f, 12f);
            shapeRect.anchoredPosition = new Vector2(-rect.sizeDelta.x * 0.5f + 16f, 0f);
            var shapeImage = pill._shapeMarker.GetComponent<Image>();
            shapeImage.sprite = GlyphLibrary.Instance.GetSprite("states", "processing"); // glyph carries meaning

            pill._label = UiFactory.Label(host.transform, "PillLabel", label, "micro-label",
                new Vector2(10f, 0f), new Vector2(rect.sizeDelta.x - 30f, 24f), TextAnchor.MiddleLeft);

            pill.SetRole(role, label);
            return pill;
        }

        public void SetRole(string role, string labelOverride)
        {
            var theme = ThemeManager.Instance.Active;
            if (_backing != null)
            {
                _backing.color = ThemeManager.Instance.StatusColor(role);
            }
            string glyph;
            switch (role)
            {
                case "success": glyph = "success"; break;
                case "warning": glyph = "warning"; break;
                case "critical": glyph = "failure"; break;
                case "pending": glyph = "processing"; break;
                case "blocked": glyph = "paused"; break;
                case "offline": glyph = "offline"; break;
                default: glyph = "dormant"; break;
            }
            if (_shapeMarker != null)
            {
                var image = _shapeMarker.GetComponent<Image>();
                if (image != null) image.sprite = GlyphLibrary.Instance.GetSprite("states", glyph);
            }
            if (_label != null && !string.IsNullOrEmpty(labelOverride)) _label.SetText(labelOverride);
        }

        public void SetLabel(string value)
        {
            if (_label != null) _label.SetText(value ?? string.Empty);
        }

        public void SetVisible(bool visible)
        {
            gameObject.SetActive(visible);
        }
    }
}
