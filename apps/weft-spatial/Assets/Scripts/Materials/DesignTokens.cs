using System;
using System.Collections.Generic;
using UnityEngine;

namespace Weft.Materials
{    /// <summary>Material spec from the "materials" section of tokens.json.</summary>
    [Serializable]
    public sealed class MaterialSpec
    {
        public string name;
        public Color baseColor;
        public float opacity = 1f;
        public float roughness = 0.5f;
        public float metallic;
        public float fresnel = 0.3f;
        public float emissive;
    }

    /// <summary>Type scale entry ("display-xl", "body", …).</summary>
    [Serializable]
    public sealed class TypeScaleEntry
    {
        public string id;
        public float size;
        public int weight;
        public float lineHeight = 1.5f;
        public float tracking;
    }

    /// <summary>One theme (obsidian-loom | porcelain-studio | nocturne-contrast).</summary>
    [Serializable]
    public sealed class ThemeSpec
    {
        public string id;
        public Color background, surface, surfaceRaised, surfaceOverlay;
        public Color border, borderStrong;
        public Color textPrimary, textSecondary, textTertiary;
        public Color accent, accentSecondary;
        public Color success, warning, critical, unknown, pending, blocked, offline, selection;
        public float panelOpacity = 0.82f;
        public float motionIntensity = 1f;
        public float bloomIntensity = 0.6f;
    }

    /// <summary>Typed view over the tokens.json document.</summary>
    public sealed class DesignTokens
    {
        public string Name = "WEFT Design System";
        public string Version = "0.0.0";
        public List<string> ThemeIds = new List<string>(3);
        public Dictionary<string, ThemeSpec> Themes = new Dictionary<string, ThemeSpec>(4, StringComparer.Ordinal);
        public Dictionary<string, Color> Foundation = new Dictionary<string, Color>(16, StringComparer.Ordinal);
        public Dictionary<string, TypeScaleEntry> TypeScale = new Dictionary<string, TypeScaleEntry>(16, StringComparer.Ordinal);
        public Dictionary<string, float> Space = new Dictionary<string, float>(12, StringComparer.Ordinal);
        public Dictionary<string, float> Radius = new Dictionary<string, float>(8, StringComparer.Ordinal);
        public List<string> MaterialIds = new List<string>(8);
        public Dictionary<string, MaterialSpec> Materials = new Dictionary<string, MaterialSpec>(8, StringComparer.Ordinal);
        public Dictionary<string, Color> AgentIdentityColors = new Dictionary<string, Color>(12, StringComparer.Ordinal);

        // Motion durations (ms) — keys mirror tokens.motion.durations.
        public float AcknowledgeMs = 90f;
        public float MicroMs = 150f;
        public float PanelMoveMs = 230f;
        public float PanelEnterMs = 270f;
        public float ObjectPlaceMs = 330f;
        public float MajorMs = 600f;

        // Spatial defaults.
        public float PanelDistanceM = 1.2f;
        public float PanelScale = 1f;
        public float EnvironmentScale = 1f;
        public float TextScale = 1f;
        public float WorkspaceRadiusM = 6f;
        public float NodeSpacingM = 1.4f;
        public float DefaultFieldOfView = 62f;

        public string DefaultThemeId
        {
            get { return ThemeIds.Count > 0 ? ThemeIds[0] : "obsidian-loom"; }
        }

        // ------------------------------------------------------------- parse --

        public static bool TryParse(JsonNode root, out DesignTokens tokens)
        {
            tokens = null;
            if (root == null || root.Kind != JsonKind.Object) return false;

            var t = new DesignTokens();
            var meta = root.Get("meta");
            if (meta != null)
            {
                t.Name = meta.Str("name", t.Name);
                t.Version = meta.Str("version", t.Version);
                var themeIds = meta.Get("themes");
                if (themeIds != null && themeIds.Kind == JsonKind.Array)
                {
                    for (int i = 0; i < themeIds.Count; i++)
                    {
                        var id = themeIds.Child(i)?.StringValue;
                        if (!string.IsNullOrEmpty(id)) t.ThemeIds.Add(id);
                    }
                }
            }

            if (root.Get("foundation") is JsonNode foundation && foundation.Kind == JsonKind.Object)
            {
                t.ParseColorMap(foundation, t.Foundation);
            }

            if (root.Get("themes") is JsonNode themes && themes.Kind == JsonKind.Object)
            {
                for (int i = 0; i < themes.Count; i++)
                {
                    var pair = themes.MemberAt(i);
                    if (pair.Value == null) continue;
                    t.Themes[pair.Key] = ParseTheme(pair.Key, pair.Value);
                }
            }

            if (root.Get("typography") is JsonNode typography && typography.Get("scale") is JsonNode scale && scale.Kind == JsonKind.Object)
            {
                for (int i = 0; i < scale.Count; i++)
                {
                    var pair = scale.MemberAt(i);
                    if (pair.Value == null) continue;
                    t.TypeScale[pair.Key] = new TypeScaleEntry
                    {
                        id = pair.Key,
                        size = (float)pair.Value.Num("size", 14),
                        weight = pair.Value.Int("weight", 400),
                        lineHeight = (float)pair.Value.Num("lineHeight", 1.5),
                        tracking = (float)pair.Value.Num("tracking", 0)
                    };
                }
            }

            t.ParseNumberMap(root.Get("space"), t.Space);
            t.ParseNumberMap(root.Get("radius"), t.Radius);

            if (root.Get("motion") is JsonNode motion && motion.Get("durations") is JsonNode durations && durations.Kind == JsonKind.Object)
            {
                t.AcknowledgeMs = (float)durations.Num("acknowledge", t.AcknowledgeMs);
                t.MicroMs = (float)durations.Num("micro", t.MicroMs);
                t.PanelMoveMs = (float)durations.Num("panel-move", t.PanelMoveMs);
                t.PanelEnterMs = (float)durations.Num("panel-enter", t.PanelEnterMs);
                t.ObjectPlaceMs = (float)durations.Num("object-place", t.ObjectPlaceMs);
                t.MajorMs = (float)durations.Num("major", t.MajorMs);
            }

            if (root.Get("spatial") is JsonNode spatial && spatial.Kind == JsonKind.Object)
            {
                t.PanelDistanceM = (float)spatial.Num("panelDistanceM", t.PanelDistanceM);
                t.PanelScale = (float)spatial.Num("panelScale", t.PanelScale);
                t.EnvironmentScale = (float)spatial.Num("environmentScale", t.EnvironmentScale);
                t.TextScale = (float)spatial.Num("textScale", t.TextScale);
                t.WorkspaceRadiusM = (float)spatial.Num("workspaceRadiusM", t.WorkspaceRadiusM);
                t.NodeSpacingM = (float)spatial.Num("nodeSpacingM", t.NodeSpacingM);
                t.DefaultFieldOfView = (float)spatial.Num("defaultFieldOfView", t.DefaultFieldOfView);
            }

            if (root.Get("materials") is JsonNode materials && materials.Kind == JsonKind.Object)
            {
                for (int i = 0; i < materials.Count; i++)
                {
                    var pair = materials.MemberAt(i);
                    if (pair.Value == null) continue;
                    var spec = new MaterialSpec
                    {
                        name = pair.Key,
                        baseColor = ParseColor(pair.Value.Str("base"), Color.gray),
                        opacity = (float)pair.Value.Num("opacity", 1),
                        roughness = (float)pair.Value.Num("roughness", 0.5),
                        metallic = (float)pair.Value.Num("metallic", 0),
                        fresnel = (float)pair.Value.Num("fresnel", 0.3),
                        emissive = (float)pair.Value.Num("emissive", 0)
                    };
                    t.Materials[pair.Key] = spec;
                    t.MaterialIds.Add(pair.Key);
                }
            }

            if (root.Get("agentIdentityColors") is JsonNode identity && identity.Kind == JsonKind.Object)
            {
                t.ParseColorMap(identity, t.AgentIdentityColors);
            }

            tokens = t;
            return t.Themes.Count > 0;
        }

        private void ParseColorMap(JsonNode node, Dictionary<string, Color> target)
        {
            if (node == null || node.Kind != JsonKind.Object) return;
            for (int i = 0; i < node.Count; i++)
            {
                var pair = node.MemberAt(i);
                if (pair.Value == null || pair.Value.Kind != JsonKind.String) continue;
                target[pair.Key] = ParseColor(pair.Value.StringValue, Color.magenta);
            }
        }

        private void ParseNumberMap(JsonNode node, Dictionary<string, float> target)
        {
            if (node == null || node.Kind != JsonKind.Object) return;
            for (int i = 0; i < node.Count; i++)
            {
                var pair = node.MemberAt(i);
                if (pair.Value == null || pair.Value.Kind != JsonKind.Number) continue;
                target[pair.Key] = (float)pair.Value.NumberValue;
            }
        }

        private static ThemeSpec ParseTheme(string id, JsonNode node)
        {
            return new ThemeSpec
            {
                id = id,
                background = ParseColor(node.Str("background"), Color.black),
                surface = ParseColor(node.Str("surface"), Color.black),
                surfaceRaised = ParseColor(node.Str("surfaceRaised"), Color.black),
                surfaceOverlay = ParseColor(node.Str("surfaceOverlay"), Color.black),
                border = ParseColor(node.Str("border"), Color.gray),
                borderStrong = ParseColor(node.Str("borderStrong"), Color.gray),
                textPrimary = ParseColor(node.Str("textPrimary"), Color.white),
                textSecondary = ParseColor(node.Str("textSecondary"), Color.gray),
                textTertiary = ParseColor(node.Str("textTertiary"), Color.gray),
                accent = ParseColor(node.Str("accent"), Color.cyan),
                accentSecondary = ParseColor(node.Str("accentSecondary"), Color.blue),
                success = ParseColor(node.Str("success"), Color.green),
                warning = ParseColor(node.Str("warning"), Color.yellow),
                critical = ParseColor(node.Str("critical"), Color.red),
                unknown = ParseColor(node.Str("unknown"), Color.gray),
                pending = ParseColor(node.Str("pending"), Color.cyan),
                blocked = ParseColor(node.Str("blocked"), new Color(0.7f, 0.6f, 1f)),
                offline = ParseColor(node.Str("offline"), Color.gray),
                selection = ParseColor(node.Str("selection"), Color.cyan),
                panelOpacity = (float)node.Num("panelOpacity", 0.85),
                motionIntensity = (float)node.Num("motionIntensity", 1),
                bloomIntensity = (float)node.Num("bloomIntensity", 0.5)
            };
        }

        public static Color ParseColor(string hex, Color fallback)
        {
            if (string.IsNullOrEmpty(hex)) return fallback;
            return ColorUtility.TryParseHtmlString(hex, out var color) ? color : fallback;
        }
    }

    /// <summary>Internal: ordered key/value access on JsonNode objects.</summary>
    internal static class JsonNodeMembers
    {
        public static KeyValuePair<string, JsonNode> MemberAt(this JsonNode node, int index)
        {
            return node != null ? node.Member(index) : default;
        }
    }
}
