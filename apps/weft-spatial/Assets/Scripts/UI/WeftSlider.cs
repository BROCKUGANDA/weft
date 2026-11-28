using System;
using UnityEngine;

namespace Weft.UI
{
    /// <summary>WEFT slider: value readout in text + a fill bar (color-independent).</summary>
    public sealed class WeftSlider : MonoBehaviour
    {
        private RectTransform _fill;
        private TMPro.TextMeshProUGUI _readout;
        private float _min;
        private float _max = 1f;
        private float _value;
        private Func<float, string> _formatter;

        public event Action<float> ValueChanged;

        public float Value => _value;

        public static WeftSlider Create(Transform parent, string name, string label, float min, float max, float initial, Action<float> onChanged)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var slider = host.AddComponent<WeftSlider>();
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = new Vector2(280f, 44f);

            UiFactory.Label(host.transform, "SliderLabel", label, "body-small",
                new Vector2(0f, 14f), new Vector2(rect.sizeDelta.x, 22f), TextAnchor.MiddleLeft);

            var track = UiFactory.Backing(host.transform, "Track", new Vector2(0f, -6f),
                new Vector2(rect.sizeDelta.x - 90f, 6f), ThemeManager.Instance.PanelMaterial);
            var trackRect = (RectTransform)track.transform;

            var fill = new GameObject("Fill", typeof(RectTransform), typeof(Image));
            fill.transform.SetParent(track.transform, false);
            var fillRect = (RectTransform)fill.transform;
            fillRect.anchorMin = Vector2.zero;
            fillRect.anchorMax = Vector2.one;
            fillRect.offsetMin = Vector2.zero;
            var fillImage = fill.GetComponent<Image>();
            var theme = ThemeManager.Instance.Active;
            fillImage.color = theme != null ? theme.accent : Color.cyan;
            slider._fill = fillRect;

            slider._readout = UiFactory.Label(host.transform, "SliderReadout", string.Empty, "coordinate",
                new Vector2(rect.sizeDelta.x * 0.5f - 34f, -6f), new Vector2(64f, 22f), TextAnchor.MiddleRight);

            slider._min = min;
            slider._max = max;
            slider.Set(initial);
            slider.ValueChanged += onChanged;
            return slider;
        }

        public void SetFormatter(Func<float, string> formatter)
        {
            _formatter = formatter;
            RefreshReadout();
        }

        public void Set(float value)
        {
            _value = Mathf.Clamp(value, _min, _max);
            if (_fill != null && _max > _min)
            {
                var sizeDelta = _fill.sizeDelta;
                _fill.localScale = new Vector3((_value - _min) / (_max - _min), 1f, 1f);
                _ = sizeDelta;
            }
            RefreshReadout();
        }

        private void RefreshReadout()
        {
            if (_readout == null) return;
            _readout.SetText(_formatter != null ? _formatter(_value) : _value.ToString("0.00"));
        }

        public void Nudge(float delta)
        {
            Set(_value + delta);
            var handler = ValueChanged;
            if (handler != null) handler(_value);
        }

        private void Update()
        {
            // Keyboard fallback for pointer dragging.
            if (Input.GetKeyDown(KeyCode.LeftArrow)) Nudge(-0.05f * (_max - _min));
            if (Input.GetKeyDown(KeyCode.RightArrow)) Nudge(0.05f * (_max - _min));
        }
    }
}
