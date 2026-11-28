using UnityEngine;
using Weft.Animation;

namespace Weft.UI
{
    /// <summary>
    /// Base glass panel: a Weft-material backing, header with glyph + title,
    /// and a content anchor. Panels dock through PanelDock and are positioned
    /// by PanelManager; they never use default Unity UI chrome.
    /// </summary>
    public class WeftPanel : MonoBehaviour
    {
        [SerializeField] private string title = "Panel";
        [SerializeField] private string headerGlyph = "panel";
        [SerializeField] private float widthMeters = 0.6f;
        [SerializeField] private float heightMeters = 0.4f;

        private GameObject _root;
        private RectTransform _contentRoot;
        private GameObject _backing;

        public RectTransform ContentRoot => _contentRoot;
        public string Title => title;

        protected virtual void Awake()
        {
            EnsureBuilt();
        }

        protected void EnsureBuilt()
        {
            if (_root != null) return;

            _root = new GameObject("WeftPanelRoot", typeof(RectTransform));
            _root.transform.SetParent(transform, false);

            var canvas = UiFactory.Canvas(_root, widthMeters, heightMeters);
            var canvasRect = (RectTransform)canvas.transform;

            _backing = UiFactory.Backing(canvas.transform, "Backing", Vector2.zero,
                canvasRect.sizeDelta, ThemeManager.Instance.PanelMaterial);
            var backingRect = (RectTransform)_backing.transform;
            backingRect.anchorMin = Vector2.zero;
            backingRect.anchorMax = Vector2.one;
            backingRect.offsetMin = Vector2.zero;
            backingRect.offsetMax = Vector2.zero;

            UiFactory.Glyph(canvas.transform, "HeaderGlyph", "navigation", "library",
                new Vector2(-canvasRect.sizeDelta.x * 0.5f + 36f, canvasRect.sizeDelta.y * 0.5f - 36f),
                new Vector2(28f, 28f), ThemeManager.Instance.Active != null ? ThemeManager.Instance.Active.accent : Color.cyan);

            UiFactory.Label(canvas.transform, "HeaderTitle", title, "heading-3",
                new Vector2(-canvasRect.sizeDelta.x * 0.5f + 60f, canvasRect.sizeDelta.y * 0.5f - 46f),
                new Vector2(canvasRect.sizeDelta.x - 120f, 30f));

            var content = new GameObject("Content", typeof(RectTransform));
            content.transform.SetParent(canvas.transform, false);
            _contentRoot = (RectTransform)content.transform;
            _contentRoot.anchorMin = new Vector2(0f, 0f);
            _contentRoot.anchorMax = new Vector2(1f, 1f);
            _contentRoot.offsetMin = new Vector2(24f, 24f);
            _contentRoot.offsetMax = new Vector2(-24f, -70f);

            BuildContent();

            UiFactory.SetLayerSafe(gameObject, "WeftPanel");
        }

        /// <summary>Subclasses populate ContentRoot here (called after the panel chrome exists).</summary>
        protected virtual void BuildContent() { }

        public void SetTitle(string value)
        {
            title = value;
            EnsureBuilt();
            var label = _root.GetComponentInChildren<TMPro.TextMeshProUGUI>();
            if (label != null && label.name == "HeaderTitle") label.SetText(value);
        }

        public void SetHeaderGlyph(string glyph)
        {
            headerGlyph = glyph;
        }

        public void Show()
        {
            EnsureBuilt();
            _root.SetActive(true);
            TransitionController.Play(gameObject, t =>
            {
                var scale = Vector3.one * t;
                _root.transform.localScale = scale;
            }, MicroAnimations.EaseDecelerate, 0.27f);
        }

        public void Hide()
        {
            if (_root == null) return;
            TransitionController.Play(gameObject, t =>
            {
                var scale = Vector3.one * t;
                _root.transform.localScale = scale;
                if (t <= 0.01f) _root.SetActive(false);
            }, MicroAnimations.EaseAccelerate, 0.15f);
        }
    }
}
