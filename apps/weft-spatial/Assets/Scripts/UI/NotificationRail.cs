using System;
using System.Collections.Generic;
using UnityEngine;

namespace Weft.UI
{
    /// <summary>
    /// Persistent notification rail docked at the left of the workspace: every
    /// toast and system notice lands here as full text with its kind. Nothing
    /// expires from the rail until dismissed.
    /// </summary>
    public sealed class NotificationRail : MonoBehaviour
    {
        private struct Entry
        {
            public string Message;
            public ToastKind Kind;
            public DateTime At;
        }

        private static readonly List<Entry> _entries = new List<Entry>(16);
        private static NotificationRail _instance;

        private RectTransform _list;
        private readonly List<UnityEngine.GameObject> _rowObjects = new List<GameObject>(16);

        public static void Post(string message, ToastKind kind)
        {
            _entries.Add(new Entry { Message = message, Kind = kind, At = DateTime.UtcNow });
            if (_entries.Count > 24) _entries.RemoveAt(0);
            if (_instance != null) _instance.Render();
        }

        private void Awake()
        {
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
            DontDestroyOnLoad(gameObject);
        }

        private void Start()
        {
            EnsureBuilt();
            Render();
        }

        private void EnsureBuilt()
        {
            if (_list != null) return;
            var canvas = UiFactory.Canvas(gameObject, 0.42f, 0.6f, 40);
            var canvasRect = (RectTransform)canvas.transform;
            UiFactory.Backing(canvas.transform, "RailBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);
            UiFactory.Label(canvas.transform, "RailTitle", "Notifications", "heading-3",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 26f), new Vector2(canvasRect.sizeDelta.x - 32f, 28f));

            var list = new GameObject("List", typeof(RectTransform));
            list.transform.SetParent(canvas.transform, false);
            _list = (RectTransform)list.transform;
            _list.anchorMin = Vector2.zero;
            _list.anchorMax = Vector2.one;
            _list.offsetMin = new Vector2(16f, 16f);
            _list.offsetMax = new Vector2(-16f, -60f);
        }

        private void Render()
        {
            if (_list == null) return;
            for (int i = 0; i < _rowObjects.Count; i++)
            {
                if (_rowObjects[i] != null) Destroy(_rowObjects[i]);
            }
            _rowObjects.Clear();

            for (int i = _entries.Count - 1; i >= 0 && _rowObjects.Count < 12; i--)
            {
                var entry = _entries[i];
                var label = UiFactory.Label(_list, "entry" + i, entry.Message, "body-small",
                    new Vector2(0f, -22f * _rowObjects.Count), new Vector2(_list.sizeDelta.x - 8f, 22f), TextAnchor.UpperLeft);
                label.color = KindColor(entry.Kind);
                _rowObjects.Add(label.gameObject);
            }
        }

        private static Color KindColor(ToastKind kind)
        {
            var theme = ThemeManager.Instance.Active;
            if (theme == null) return Color.white;
            switch (kind)
            {
                case ToastKind.Success: return theme.success;
                case ToastKind.Warning: return theme.warning;
                case ToastKind.Error: return theme.critical;
                default: return theme.textSecondary;
            }
        }
    }
}
