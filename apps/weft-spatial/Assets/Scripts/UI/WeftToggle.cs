using System;
using UnityEngine;
using UnityEngine.UI;

namespace Weft.UI
{
    /// <summary>WEFT toggle: track + knob with a check glyph; label carries state text.</summary>
    public sealed class WeftToggle : MonoBehaviour
    {
        private Image _track;
        private GameObject _knob;
        private bool _isOn;
        private string _onText = "On";
        private string _offText = "Off";

        public event Action<bool> Toggled;

        public bool IsOn => _isOn;

        public static WeftToggle Create(Transform parent, string name, string label, bool initial, Action<bool> onToggle)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var toggle = host.AddComponent<WeftToggle>();
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = new Vector2(220f, 40f);

            toggle._track = UiFactory.Backing(host.transform, "Track", new Vector2(-rect.sizeDelta.x * 0.5f + 26f, 0f),
                new Vector2(44f, 22f), ThemeManager.Instance.PanelMaterial).GetComponent<Image>();

            toggle._knob = new GameObject("Knob", typeof(RectTransform), typeof(Image));
            toggle._knob.transform.SetParent(toggle._track.transform, false);
            var knobRect = (RectTransform)toggle._knob.transform;
            knobRect.sizeDelta = new Vector2(18f, 18f);
            toggle._knob.GetComponent<Image>().color = Color.white;

            UiFactory.Label(host.transform, "ToggleLabel", label, "body",
                new Vector2(40f, 0f), new Vector2(rect.sizeDelta.x - 60f, 30f), TextAnchor.MiddleLeft);

            toggle.Toggled += onToggle;
            toggle.Set(initial);
            return toggle;
        }

        public void SetLabels(string on, string off)
        {
            _onText = on;
            _offText = off;
        }

        public void Set(bool value)
        {
            _isOn = value;
            if (_knob != null)
            {
                var rect = (RectTransform)_knob.transform;
                rect.anchoredPosition = new Vector2(_isOn ? 11f : -11f, 0f);
            }
            var theme = ThemeManager.Instance.Active;
            if (_track != null && theme != null)
            {
                _track.color = _isOn ? theme.success : theme.offline;
            }
        }

        public void Flip()
        {
            Set(!_isOn);
            var handler = Toggled;
            if (handler != null) handler(_isOn);
        }

        private void OnMouseDown()
        {
            Flip();
        }
    }
}
