using UnityEngine;
using TMPro;
using Weft.Materials;
using Weft.Spatial.Layout;

namespace Weft.UI
{
    /// <summary>
    /// Text sized by the WEFT type scale, scaled by the comfort text scale, and
    /// enlarged by viewing distance so floating panels never show tiny desktop
    /// text (accessibility: scale to viewing distance).
    /// </summary>
    [RequireComponent(typeof(TextMeshProUGUI))]
    public sealed class WeftText : MonoBehaviour
    {
        [SerializeField] private string typeId = "body";
        [SerializeField] private bool scaleWithDistance = true;

        private TextMeshProUGUI _text;
        private float _baseSize;

        public string TypeId
        {
            get { return typeId; }
            set { typeId = value; Apply(); }
        }

        private void Awake()
        {
            _text = GetComponent<TextMeshProUGUI>();
            Apply();
        }

        private void OnEnable()
        {
            if (ThemeManager.HasInstance) ThemeManager.Instance.ThemeChanged += OnThemeChanged;
        }

        private void OnDisable()
        {
            if (ThemeManager.HasInstance) ThemeManager.Instance.ThemeChanged -= OnThemeChanged;
        }

        private void OnThemeChanged(ThemeSpec theme)
        {
            Apply();
        }

        public void Apply()
        {
            if (_text == null) _text = GetComponent<TextMeshProUGUI>();
            var tokens = DesignTokenImporter.GetOrFallback();
            if (tokens.TypeScale.TryGetValue(typeId, out var entry))
            {
                _baseSize = entry.size;
                _text.fontStyle = entry.weight >= 600 ? FontStyles.Medium : FontStyles.Normal;
            }
            else
            {
                _baseSize = 14f;
            }

            float distanceBoost = 1f;
            if (scaleWithDistance)
            {
                // Scale toward the viewer: 1 at the reference panel distance,
                // growing up to 1.6x when a panel is pushed away.
                var camera = Camera.main;
                if (camera != null)
                {
                    float distance = Vector3.Distance(camera.transform.position, transform.position);
                    distanceBoost = Mathf.Clamp(distance / Mathf.Max(tokens.PanelDistanceM, 0.1f), 1f, 1.6f);
                }
            }
            float comfortScale = ComfortSettings.Instance != null ? ComfortSettings.Instance.TextScale : 1f;
            _text.fontSize = _baseSize * comfortScale * distanceBoost * tokens.TextScale;
            _text.color = ThemeManager.TextColor(typeId);
        }

        public void SetText(string value)
        {
            if (_text == null) _text = GetComponent<TextMeshProUGUI>();
            _text.SetText(value ?? string.Empty);
        }

        public TextMeshProUGUI Tmp
        {
            get
            {
                if (_text == null) _text = GetComponent<TextMeshProUGUI>();
                return _text;
            }
        }
    }
}
