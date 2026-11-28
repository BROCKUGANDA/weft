using UnityEngine;

namespace Weft.Animation
{
    /// <summary>
    /// Motion authority: durations from the token document, scaled by the
    /// active theme's motionIntensity and the user's comfort settings.
    /// Reduced motion collapses durations to ~0 and disables flow/displacement.
    /// </summary>
    public static class MotionProfile
    {
        private static bool _reducedMotion;
        private static float _intensity = 1f;
        private static float _textScale = 1f;

        public static bool ReducedMotion
        {
            get { return _reducedMotion; }
            set { _reducedMotion = value; }
        }

        public static float Intensity
        {
            get { return _reducedMotion ? 0f : _intensity; }
            set { _intensity = Mathf.Clamp(value, 0.2f, 2f); }
        }

        public static float TextScale
        {
            get { return _textScale; }
            set { _textScale = Mathf.Clamp(value, 0.7f, 2f); }
        }

        /// <summary>Durations mirror tokens.motion.durations (ms).</summary>
        public static float Acknowledge => Scaled(90f);
        public static float Micro => Scaled(150f);
        public static float PanelMove => Scaled(230f);
        public static float PanelEnter => Scaled(270f);
        public static float ObjectPlace => Scaled(330f);
        public static float Major => Scaled(600f);

        private static float Scaled(float ms)
        {
            return ms * 0.001f * Intensity;
        }

        public static void SyncFromTokens()
        {
            var tokens = Weft.Materials.DesignTokenImporter.GetOrFallback();
            var theme = tokens.DefaultThemeId != null &&
                        tokens.Themes.TryGetValue(tokens.DefaultThemeId, out var t) ? t : null;
            Intensity = theme != null ? theme.motionIntensity : 1f;
        }
    }
}
