using System;
using System.IO;
using UnityEngine;

namespace Weft.Materials
{
    /// <summary>
    /// Loads <c>Assets/StreamingAssets/design-tokens.json</c> (a verbatim copy
    /// of packages/design-tokens/src/tokens.json) and applies it at runtime.
    /// The tokens are the single visual authority: colors, type scale, motion
    /// durations, materials, spatial defaults and agent identity colors all
    /// flow from this document. Never edited by hand.
    /// </summary>
    public static class DesignTokenImporter
    {
        private const string TokenFile = "design-tokens.json";

        public static DesignTokens Tokens { get; private set; }

        public static bool LoadFromStreamingAssets(out string error)
        {
            Tokens = null;
            try
            {
                var path = Path.Combine(Application.streamingAssetsPath, TokenFile);
                if (!File.Exists(path))
                {
                    error = "design-tokens.json not found in StreamingAssets";
                    return false;
                }
                var json = File.ReadAllText(path);
                if (!JsonNode.TryParse(json, out var root) || !DesignTokens.TryParse(root, out var tokens))
                {
                    error = "design-tokens.json is not a valid WEFT token document";
                    return false;
                }
                Tokens = tokens;
                error = null;
                return true;
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return false;
            }
        }

        /// <summary>Parse from a string (tests / editor import window).</summary>
        public static bool LoadFromString(string json, out string error)
        {
            Tokens = null;
            if (!JsonNode.TryParse(json, out var root) || !DesignTokens.TryParse(root, out var tokens))
            {
                error = "Invalid token document";
                return false;
            }
            Tokens = tokens;
            error = null;
            return true;
        }

        /// <summary>Safe accessor; falls back to a built-in minimal theme if tokens are missing.</summary>
        public static DesignTokens GetOrFallback()
        {
            if (Tokens != null) return Tokens;
            var fallback = new DesignTokens();
            var obsidian = new ThemeSpec
            {
                id = "obsidian-loom",
                background = DesignTokens.ParseColor("#07090D", Color.black),
                surface = DesignTokens.ParseColor("#111720", Color.black),
                surfaceRaised = DesignTokens.ParseColor("#171F2A", Color.black),
                surfaceOverlay = DesignTokens.ParseColor("#1D2935", Color.black),
                border = DesignTokens.ParseColor("#293744", Color.gray),
                borderStrong = DesignTokens.ParseColor("#3C4A57", Color.gray),
                textPrimary = DesignTokens.ParseColor("#E1E8E5", Color.white),
                textSecondary = DesignTokens.ParseColor("#9DA6B1", Color.gray),
                textTertiary = DesignTokens.ParseColor("#798591", Color.gray),
                accent = DesignTokens.ParseColor("#65E4D1", Color.cyan),
                accentSecondary = DesignTokens.ParseColor("#729BFA", Color.blue),
                success = DesignTokens.ParseColor("#8BCFAD", Color.green),
                warning = DesignTokens.ParseColor("#E5A875", Color.yellow),
                critical = DesignTokens.ParseColor("#E4574C", Color.red),
                unknown = DesignTokens.ParseColor("#798591", Color.gray),
                pending = DesignTokens.ParseColor("#65E4D1", Color.cyan),
                blocked = DesignTokens.ParseColor("#B69CEB", new Color(0.7f, 0.6f, 1f)),
                offline = DesignTokens.ParseColor("#5D6975", Color.gray),
                selection = DesignTokens.ParseColor("#65E4D1", Color.cyan)
            };
            fallback.Themes[obsidian.id] = obsidian;
            fallback.ThemeIds.Add(obsidian.id);
            Tokens = fallback;
            return fallback;
        }
    }
}
