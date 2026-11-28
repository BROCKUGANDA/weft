using System;
using System.Collections.Generic;
using UnityEngine;
using TMPro;
using Weft.UI;

namespace Weft.Spatial.Loom
{
    /// <summary>
    /// The breadcrumb strip: shows the navigation trail and the always-present
    /// Back affordance. Never color-only: mode name + focus label are text.
    /// </summary>
    public sealed class SpatialBreadcrumb : MonoBehaviour
    {
        private SpatialNavigation _navigation;
        private Canvas _canvas;
        private readonly List<TMP_Text> _crumbLabels = new List<TMP_Text>(8);

        public void Bind(SpatialNavigation navigation, Transform host)
        {
            _navigation = navigation;
            EnsureBuilt(host);
            if (navigation != null)
            {
                navigation.BreadcrumbPushed += OnBreadcrumb;
                navigation.ModeChanged += OnModeChanged;
            }
            Render();
        }

        private void EnsureBuilt(Transform host)
        {
            if (_canvas != null) return;
            var root = new GameObject("BreadcrumbPanel", typeof(RectTransform));
            root.transform.SetParent(host, false);
            _canvas = UiFactory.Canvas(root, 0.7f, 0.08f, 5);
            var canvasRect = (RectTransform)_canvas.transform;

            UiFactory.Backing(_canvas.transform, "CrumbsBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);

            for (int i = 0; i < 5; i++)
            {
                var label = UiFactory.Label(_canvas.transform, "Crumb" + i, i == 0 ? "Global" : "",
                    "micro-label",
                    new Vector2(-canvasRect.sizeDelta.x * 0.5f + 90f + i * 110f, 0f),
                    new Vector2(105f, 24f));
                _crumbLabels.Add(label);
            }
        }

        private void OnBreadcrumb(Breadcrumb crumb) => Render();

        private void OnModeChanged(NavigationMode from, NavigationMode to) => Render();

        private void Render()
        {
            if (_navigation == null) return;
            var trail = _navigation.Trail;
            for (int i = 0; i < _crumbLabels.Count; i++)
            {
                int index = trail.Count - _crumbLabels.Count + i;
                if (index >= 0 && index < trail.Count)
                {
                    var crumb = trail[index];
                    string modeLabel = crumb.Mode.ToString();
                    string focus = string.IsNullOrEmpty(crumb.FocusId) ? string.Empty : " · " + Shorten(crumb.FocusId);
                    _crumbLabels[i].SetText(modeLabel + focus);
                }
                else
                {
                    _crumbLabels[i].SetText(i == 0 && trail.Count == 0 ? "Global" : string.Empty);
                }
            }
        }

        private static string Shorten(string id)
        {
            return id.Length <= 10 ? id : id.Substring(0, 10);
        }

        public void Back()
        {
            if (_navigation != null) _navigation.Back();
        }

        private void OnDestroy()
        {
            if (_navigation != null)
            {
                _navigation.BreadcrumbPushed -= OnBreadcrumb;
                _navigation.ModeChanged -= OnModeChanged;
            }
        }
    }
}
