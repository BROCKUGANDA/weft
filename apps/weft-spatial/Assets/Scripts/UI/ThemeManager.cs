using System;
using System.Collections.Generic;
using UnityEngine;
using Weft.Materials;

namespace Weft.UI
{
    /// <summary>
    /// The three token themes (obsidian-loom / porcelain-studio /
    /// nocturne-contrast), applied to shared UI materials and broadcast to all
    /// WeftText/WeftPanel instances. Themes come from the token document only.
    /// </summary>
    public sealed class ThemeManager
    {
        private static ThemeManager _instance;
        public static ThemeManager Instance => _instance ??= new ThemeManager();
        public static bool HasInstance => _instance != null;

        private readonly Dictionary<string, ThemeSpec> _themes = new Dictionary<string, ThemeSpec>(4, StringComparer.Ordinal);
        private ThemeSpec _active;
        private Material _panelMaterial;
        private Material _raiseMaterial;
        private Material _overlayMaterial;

        public event Action<ThemeSpec> ThemeChanged;

        public string ActiveThemeName => _active != null ? _active.id : "obsidian-loom";
        public ThemeSpec Active => _active;

        /// <summary>Shared backing materials (theme-reactive, reused by all panels).</summary>
        public Material PanelMaterial
        {
            get
            {
                if (_panelMaterial == null) _panelMaterial = MaterialLibrary.Instance.Get(WeftMaterial.ObsidianGlass);
                return _panelMaterial;
            }
        }

        public Material RaisedMaterial
        {
            get
            {
                if (_raiseMaterial == null) _raiseMaterial = MaterialLibrary.Instance.Get(WeftMaterial.SmokedCrystal);
                return _raiseMaterial;
            }
        }

        public Material OverlayMaterial
        {
            get
            {
                if (_overlayMaterial == null) _overlayMaterial = MaterialLibrary.Instance.Get(WeftMaterial.HolographicMesh);
                return _overlayMaterial;
            }
        }

        public void Initialize()
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            _themes.Clear();
            foreach (var pair in tokens.Themes)
            {
                _themes[pair.Key] = pair.Value;
            }
            Apply(tokens.DefaultThemeId);
        }

        public bool Apply(string themeId)
        {
            if (!_themes.TryGetValue(themeId, out var theme))
            {
                if (_themes.Count == 0) return false;
                foreach (var pair in _themes) { theme = pair.Value; break; }
            }
            _active = theme;
            MaterialLibrary.Instance.ApplyTheme(theme);
            var handler = ThemeChanged;
            if (handler != null) handler(theme);
            return true;
        }

        public IReadOnlyList<string> ThemeIds()
        {
            return new List<string>(_themes.Keys);
        }

        // ------------------------------------------------------ color roles --

        public static Color TextColor(string typeId)
        {
            var theme = Instance._active;
            if (theme == null) return Color.white;
            switch (typeId)
            {
                case "caption":
                case "micro-label":
                case "coordinate":
                case "diagnostic":
                    return theme.textTertiary;
                case "body-small":
                case "body":
                    return theme.textSecondary;
                case "heading-1":
                case "heading-2":
                case "heading-3":
                case "display-l":
                case "display-xl":
                    return theme.textPrimary;
                default:
                    return theme.textPrimary;
            }
        }

        public Color StatusColor(string role)
        {
            if (_active == null) return Color.gray;
            switch (role)
            {
                case "success": return _active.success;
                case "warning": return _active.warning;
                case "critical": return _active.critical;
                case "pending": return _active.pending;
                case "blocked": return _active.blocked;
                case "offline": return _active.offline;
                case "unknown": return _active.unknown;
                case "selection": return _active.selection;
                case "accent": return _active.accent;
                case "accentSecondary": return _active.accentSecondary;
                default: return _active.textPrimary;
            }
        }
    }
}
