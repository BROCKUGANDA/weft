using UnityEngine;
using UnityEngine.UI;

namespace Weft.UI
{
    /// <summary>
    /// Empty state: honest explanation when a region has no data (no runs yet,
    /// no measured evaluations, no approvals). Never a spinner for "empty" and
    /// never placeholder data.
    /// </summary>
    public sealed class EmptyState : MonoBehaviour
    {
        private static EmptyState _last;

        public static void ShowIn(RectTransform parent, string explanation)
        {
            ClearStatic();

            var host = new GameObject("EmptyState", typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var rect = (RectTransform)host.transform;
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            var state = host.AddComponent<EmptyState>();
            _last = state;

            UiFactory.Glyph(host.transform, "EmptyGlyph", "states", "dormant", Vector2.zero, new Vector2(40f, 40f),
                ThemeManager.Instance.Active != null ? ThemeManager.Instance.Active.unknown : Color.gray);
            UiFactory.Label(host.transform, "EmptyTitle", "Nothing here yet", "body",
                new Vector2(0f, -34f), new Vector2(320f, 26f), TextAnchor.MiddleCenter);
            UiFactory.Label(host.transform, "EmptyExplanation", explanation, "body-small",
                new Vector2(0f, -60f), new Vector2(320f, 60f), TextAnchor.MiddleCenter);
        }

        public static void ClearStatic()
        {
            if (_last != null && _last.gameObject != null) Destroy(_last.gameObject);
            _last = null;
        }
    }
}
