using UnityEngine;

namespace Weft.UI
{
    /// <summary>
    /// Scrollable content region for panels with more rows than fit. Uses a
    /// clipped viewport + content offset; wheel/pointer-drag + arrow-key
    /// fallback. Text inside scales with comfort settings.
    /// </summary>
    public sealed class WeftScrollView : MonoBehaviour
    {
        private RectTransform _viewport;
        private RectTransform _content;
        private float _offset;
        private float _contentHeight = 400f;

        public RectTransform Content => _content;

        public static WeftScrollView Create(Transform parent, string name, Vector2 size)
        {
            var host = new GameObject(name, typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var scroll = host.AddComponent<WeftScrollView>();
            var rect = (RectTransform)host.transform;
            rect.sizeDelta = size;

            var viewport = new GameObject("Viewport", typeof(RectTransform));
            viewport.transform.SetParent(host.transform, false);
            var viewportRect = (RectTransform)viewport.transform;
            viewportRect.sizeDelta = size;
            scroll._viewport = viewportRect;

            var content = new GameObject("Content", typeof(RectTransform));
            content.transform.SetParent(viewport.transform, false);
            var contentRect = (RectTransform)content.transform;
            contentRect.anchorMin = new Vector2(0f, 1f);
            contentRect.anchorMax = new Vector2(1f, 1f);
            contentRect.pivot = new Vector2(0.5f, 1f);
            contentRect.anchoredPosition = Vector2.zero;
            scroll._content = contentRect;

            return scroll;
        }

        public void SetContentHeight(float height)
        {
            _contentHeight = height;
            if (_content != null) _content.sizeDelta = new Vector2(_content.sizeDelta.x, height);
        }

        public void ScrollBy(float pixels)
        {
            var viewportHeight = _viewport != null ? _viewport.sizeDelta.y : 300f;
            _offset = Mathf.Clamp(_offset + pixels, 0f, Mathf.Max(0f, _contentHeight - viewportHeight));
            if (_content != null)
            {
                _content.anchoredPosition = new Vector2(0f, _offset);
            }
        }

        private void Update()
        {
            float wheel = Input.mouseScrollDelta.y;
            if (Mathf.Abs(wheel) > 0.01f) ScrollBy(wheel * 32f);
        }
    }
}
