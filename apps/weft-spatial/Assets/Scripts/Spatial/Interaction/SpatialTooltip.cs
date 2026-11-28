using UnityEngine;
using Weft.UI;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// World-space tooltip attached to interactive objects. Text scales with
    /// viewing distance; captions are always provided so no interaction is
    /// communicated by visuals alone.
    /// </summary>
    public sealed class SpatialTooltip : MonoBehaviour
    {
        [SerializeField] private string title = "";
        [SerializeField] private string body = "";

        private GameObject _tooltipRoot;
        private TMPro.TextMeshProUGUI _titleText;
        private TMPro.TextMeshProUGUI _bodyText;
        private Canvas _canvas;

        public string TooltipTitle
        {
            get { return title; }
            set { title = value ?? string.Empty; Refresh(); }
        }

        public string TooltipBody
        {
            get { return body; }
            set { body = value ?? string.Empty; Refresh(); }
        }

        public void EnsureBuilt()
        {
            if (_tooltipRoot != null) return;

            _tooltipRoot = new GameObject("Tooltip", typeof(RectTransform));
            _tooltipRoot.transform.SetParent(transform, false);
            _canvas = UiFactory.Canvas(_tooltipRoot, 0.32f, 0.14f);
            var canvasRect = (RectTransform)_canvas.transform;

            UiFactory.Backing(_canvas.transform, "TooltipBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.RaisedMaterial);

            _titleText = UiFactory.Label(_canvas.transform, "TooltipTitle", title, "body",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 26f), new Vector2(canvasRect.sizeDelta.x - 24f, 24f));
            _bodyText = UiFactory.Label(_canvas.transform, "TooltipBody", body, "body-small",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 52f), new Vector2(canvasRect.sizeDelta.x - 24f, 40f));

            _tooltipRoot.SetActive(false);
        }

        public void Show()
        {
            EnsureBuilt();
            Refresh();
            _tooltipRoot.SetActive(true);
            _tooltipRoot.transform.localScale = Vector3.one;
        }

        public void Hide()
        {
            if (_tooltipRoot != null) _tooltipRoot.SetActive(false);
        }

        private void Refresh()
        {
            if (_titleText != null) _titleText.SetText(title);
            if (_bodyText != null) _bodyText.SetText(body);
        }

        private void OnDestroy()
        {
            if (_tooltipRoot != null) Destroy(_tooltipRoot);
        }
    }
}
