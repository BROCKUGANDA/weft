using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace Weft.UI
{
    /// <summary>
    /// Loads the glyph manifest + SVG sources (Assets/StreamingAssets/glyphs/**,
    /// synced from @weft/glyph-assets) and rasterizes them on demand into
    /// sprites via the dependency-free stroke rasterizer. Cache is keyed by
    /// (glyph, resolution); textures are generated at most once per key.
    /// </summary>
    public sealed class GlyphLibrary
    {
        private static GlyphLibrary _instance;
        public static GlyphLibrary Instance => _instance ??= new GlyphLibrary();

        public const int ViewBox = 32;
        public const float StrokeWidth = 1.75f;

        private readonly Dictionary<string, Sprite> _cache = new Dictionary<string, Sprite>(64, StringComparer.Ordinal);
        private readonly Dictionary<string, string> _sources = new Dictionary<string, string>(64, StringComparer.Ordinal);
        private readonly Dictionary<string, List<string>> _families = new Dictionary<string, List<string>>(8, StringComparer.Ordinal);
        private readonly Dictionary<string, Texture2D> _textureCache = new Dictionary<string, Texture2D>(64, StringComparer.Ordinal);

        public int Initialize()
        {
            _sources.Clear();
            _families.Clear();
            var manifestPath = Path.Combine(Application.streamingAssetsPath, "glyph-manifest.json");
            if (!JsonNode.TryParse(ReadFile(manifestPath), out var manifest) || manifest.Kind != JsonKind.Object)
            {
                return 0;
            }

            var familiesNode = manifest.Get("families");
            if (familiesNode != null && familiesNode.Kind == JsonKind.Object)
            {
                for (int i = 0; i < familiesNode.Count; i++)
                {
                    var family = familiesNode.Member(i);
                    if (family.Value == null || family.Value.Kind != JsonKind.Array) continue;
                    var names = new List<string>(family.Value.Count);
                    for (int j = 0; j < family.Value.Count; j++)
                    {
                        var name = family.Value.Child(j)?.StringValue;
                        if (string.IsNullOrEmpty(name)) continue;
                        names.Add(name);
                        var svgPath = Path.Combine(Application.streamingAssetsPath,
                            Path.Combine("glyphs", Path.Combine(family.Key, name + ".svg")));
                        var source = ReadFile(svgPath);
                        if (source != null) _sources[family.Key + "/" + name] = source;
                    }
                    _families[family.Key] = names;
                }
            }

            // Brand marks (emblem, monogram).
            var brandNode = manifest.Get("brand");
            if (brandNode != null && brandNode.Kind == JsonKind.Array)
            {
                var names = new List<string>(brandNode.Count);
                for (int i = 0; i < brandNode.Count; i++)
                {
                    var name = brandNode.Child(i)?.StringValue;
                    if (string.IsNullOrEmpty(name)) continue;
                    names.Add(name);
                    var svgPath = Path.Combine(Application.streamingAssetsPath, Path.Combine("glyphs", Path.Combine("brand", name + ".svg")));
                    var source = ReadFile(svgPath);
                    if (source != null) _sources["brand/" + name] = source;
                }
                _families["brand"] = names;
            }

            return _sources.Count;
        }

        public int Count => _sources.Count;

        public IReadOnlyList<string> Family(string family)
        {
            return _families.TryGetValue(family, out var list) ? list : (IReadOnlyList<string>)Array.Empty<string>();
        }

        public Sprite GetSprite(string family, string name, int resolution = 96)
        {
            var key = family + "/" + name;
            if (_cache.TryGetValue(key, out var sprite)) return sprite;

            if (!_sources.TryGetValue(key, out var source))
            {
                return null; // never throw on missing optional glyph
            }

            var texture = GetTexture(family, name, resolution);
            if (texture == null) return null;

            sprite = Sprite.Create(texture, new Rect(0, 0, texture.width, texture.height),
                new Vector2(0.5f, 0.5f), (float)resolution / (ViewBox / 2f), 0, SpriteMeshType.FullRect);
            sprite.name = key;
            _cache[key] = sprite;
            return sprite;
        }

        public Texture2D GetTexture(string family, string name, int resolution = 96)
        {
            var key = family + "/" + name + "@" + resolution;
            if (_textureCache.TryGetValue(key, out var cached)) return cached;
            if (!_sources.TryGetValue(family + "/" + name, out var source)) return null;

            var shape = WeftSvgRasterizer.Rasterize(source, resolution, family == "brand" ? 2.4f : 1f);
            if (shape == null) return null;
            _textureCache[key] = shape;
            return shape;
        }

        private static string ReadFile(string path)
        {
            try
            {
                return File.Exists(path) ? File.ReadAllText(path) : null;
            }
            catch (Exception)
            {
                return null;
            }
        }
    }

    /// <summary>
    /// Stroke-only SVG rasterizer for the WEFT glyph vocabulary (M/L/H/V/C/A/Z
    /// + circle, viewBox 32, stroke 1.75). The glyph generator emits exactly
    /// this subset; supporting it directly removes the external SVG-importer
    /// dependency. Output: white strokes on transparent — tint via UI color.
    /// </summary>
    public static class WeftSvgRasterizer
    {
        public static Texture2D Rasterize(string svg, int resolution, float strokeScale)
        {
            try
            {
                var commands = new List<Vector2[]>(16);
                ParseSvg(svg, commands);
                if (commands.Count == 0) return null;

                var texture = new Texture2D(resolution, resolution, TextureFormat.ARGB32, false)
                {
                    filterMode = FilterMode.Bilinear,
                    wrapMode = TextureWrapMode.Clamp
                };

                var pixels = new Color32[resolution * resolution];
                float strokeHalf = (1.75f * strokeScale) * 0.5f;

                for (int c = 0; c < commands.Count; c++)
                {
                    var polyline = commands[c];
                    for (int i = 0; i + 1 < polyline.Length; i++)
                    {
                        DrawCapsule(pixels, resolution, polyline[i], polyline[i + 1], strokeHalf);
                    }
                }

                texture.SetPixels32(pixels);
                texture.Apply(false, false);
                return texture;
            }
            catch (Exception)
            {
                return null;
            }
        }

        // ------------------------------------------------------------ parse --

        private static void ParseSvg(string svg, List<Vector2[]> target)
        {
            int cursor = 0;
            while ((cursor = svg.IndexOf("<path", cursor, StringComparison.Ordinal)) >= 0)
            {
                int dataStart = svg.IndexOf("d=\"", cursor, StringComparison.Ordinal);
                int elementEnd = svg.IndexOf('>', cursor);
                if (dataStart < 0 || (elementEnd >= 0 && dataStart > elementEnd))
                {
                    cursor += 5;
                    continue;
                }
                dataStart += 3;
                int dataEnd = svg.IndexOf('"', dataStart);
                if (dataEnd < 0) break;
                FlattenPath(svg.Substring(dataStart, dataEnd - dataStart), target);
                cursor = dataEnd;
            }

            cursor = 0;
            while ((cursor = svg.IndexOf("<circle", cursor, StringComparison.Ordinal)) >= 0)
            {
                int elementEnd = svg.IndexOf("/>", cursor, StringComparison.Ordinal);
                int scanEnd = elementEnd >= 0 ? elementEnd : cursor + 128;
                var cx = Attr(svg, cursor, "cx");
                var cy = Attr(svg, cursor, "cy");
                var r = Attr(svg, cursor, "r");
                if (cx != null && cy != null && r != null)
                {
                    FlattenCircle(ParseFloat(cx), ParseFloat(cy), ParseFloat(r), target);
                }
                cursor = scanEnd;
            }
        }

        private static string Attr(string svg, int from, string name)
        {
            int at = svg.IndexOf(name + "=\"", from, StringComparison.Ordinal);
            if (at < 0) return null;
            int start = at + name.Length + 2;
            int end = svg.IndexOf('"', start);
            return end < 0 ? null : svg.Substring(start, end - start);
        }

        private static float ParseFloat(string value)
        {
            return float.TryParse(value, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out var parsed) ? parsed : 0f;
        }

        /// <summary>Flattens path commands (M/L/H/V/C/A/Z + relative) to polylines.</summary>
        private static void FlattenPath(string data, List<Vector2[]> target)
        {
            var pen = new Vector2(0, 0);
            var start = pen;
            var points = new List<Vector2>(32);
            int i = 0;
            char command = ' ';
            var numbers = new float[8];

            while (i < data.Length)
            {
                char c = data[i];
                if (char.IsLetter(c))
                {
                    if (points.Count > 1)
                    {
                        target.Add(points.ToArray());
                        points = new List<Vector2>(16);
                    }
                    command = c;
                    i++;
                    if (command == 'M' || command == 'm') { }
                    continue;
                }
                if (char.IsWhiteSpace(c) || c == ',') { i++; continue; }

                switch (char.ToUpperInvariant(command))
                {
                    case 'M':
                        i = ReadNumbers(data, i, numbers, 2);
                        if (char.IsUpper(command)) pen = new Vector2(numbers[0], numbers[1]);
                        else pen += new Vector2(numbers[0], numbers[1]);
                        start = pen;
                        points.Add(pen);
                        command = char.IsUpper(command) ? 'L' : 'l';
                        break;
                    case 'L':
                        i = ReadNumbers(data, i, numbers, 2);
                        if (char.IsUpper(command)) pen = new Vector2(numbers[0], numbers[1]);
                        else pen += new Vector2(numbers[0], numbers[1]);
                        points.Add(pen);
                        break;
                    case 'H':
                        i = ReadNumbers(data, i, numbers, 1);
                        pen = new Vector2(char.IsUpper(command) ? numbers[0] : pen.x + numbers[0], pen.y);
                        points.Add(pen);
                        break;
                    case 'V':
                        i = ReadNumbers(data, i, numbers, 1);
                        pen = new Vector2(pen.x, char.IsUpper(command) ? numbers[0] : pen.y + numbers[0]);
                        points.Add(pen);
                        break;
                    case 'C':
                        i = ReadNumbers(data, i, numbers, 6);
                        Vector2 c1 = char.IsUpper(command) ? new Vector2(numbers[0], numbers[1]) : pen + new Vector2(numbers[0], numbers[1]);
                        Vector2 c2 = char.IsUpper(command) ? new Vector2(numbers[2], numbers[3]) : pen + new Vector2(numbers[2], numbers[3]);
                        Vector2 to = char.IsUpper(command) ? new Vector2(numbers[4], numbers[5]) : pen + new Vector2(numbers[4], numbers[5]);
                        FlattenCubic(pen, c1, c2, to, points);
                        pen = to;
                        break;
                    case 'A':
                        i = ReadNumbers(data, i, numbers, 7);
                        Vector2 arcTo = char.IsUpper(command) ? new Vector2(numbers[5], numbers[6]) : pen + new Vector2(numbers[5], numbers[6]);
                        FlattenArc(pen, numbers[0], numbers[1], numbers[3] == 1, numbers[4] == 1, arcTo, points);
                        pen = arcTo;
                        break;
                    case 'Z':
                        pen = start;
                        points.Add(pen);
                        i++;
                        break;
                    default:
                        i++; // unsupported command: skip (glyph set never emits it)
                        break;
                }
            }

            if (points.Count > 1) target.Add(points.ToArray());
        }

        private static int ReadNumbers(string data, int i, float[] buffer, int count)
        {
            for (int n = 0; n < count; n++)
            {
                while (i < data.Length && (char.IsWhiteSpace(data[i]) || data[i] == ',')) i++;
                int start = i;
                while (i < data.Length && (char.IsDigit(data[i]) || data[i] == '.' || data[i] == '-' || data[i] == '+' ||
                                            data[i] == 'e' || data[i] == 'E'))
                {
                    // Stop 'e' when it starts a new number context (rare in glyphs).
                    i++;
                }
                buffer[n] = start < i ? ParseFloat(data.Substring(start, i - start)) : 0f;
            }
            return i;
        }

        private static void FlattenCircle(float cx, float cy, float r, List<Vector2[]> target)
        {
            const int segments = 48;
            var points = new Vector2[segments + 1];
            for (int i = 0; i <= segments; i++)
            {
                float angle = i / (float)segments * Mathf.PI * 2f;
                points[i] = new Vector2(cx + Mathf.Cos(angle) * r, cy + Mathf.Sin(angle) * r);
            }
            target.Add(points);
        }

        private static void FlattenCubic(Vector2 from, Vector2 c1, Vector2 c2, Vector2 to, List<Vector2> points)
        {
            const int steps = 16;
            for (int s = 1; s <= steps; s++)
            {
                float t = s / (float)steps;
                float u = 1f - t;
                points.Add(u * u * u * from + 3f * u * u * t * c1 + 3f * u * t * t * c2 + t * t * t * to);
            }
        }

        /// <summary>Endpoint arc (SVG A) flattened by center-parameterization.</summary>
        private static void FlattenArc(Vector2 from, float rx, float ry, bool largeArc, bool sweep, Vector2 to, List<Vector2> points)
        {
            if (rx <= 0f || ry <= 0f) return;
            float phi = Mathf.Atan2(to.y - from.y, to.x - from.x + 1e-6f);

            // Correct endpoint parameterization (per SVG spec F.6.5).
            float cosPhi = Mathf.Cos(phi), sinPhi = Mathf.Sin(phi);
            float dx = (from.x - to.x) / 2f, dy = (from.y - to.y) / 2f;
            float x1 = cosPhi * dx + sinPhi * dy;
            float y1 = -sinPhi * dx + cosPhi * dy;
            float lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
            if (lambda > 1f)
            {
                float scale = Mathf.Sqrt(lambda);
                rx *= scale; ry *= scale;
            }
            float sign = (largeArc != sweep) ? 1f : -1f;
            float numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
            float denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1;
            float co = sign * Mathf.Sqrt(Mathf.Max(0f, numerator / Mathf.Max(denominator, 1e-8f)));
            float cxp = co * rx * y1 / ry;
            float cyp = -co * ry * x1 / rx;

            float ox = cosPhi * cxp - sinPhi * cyp;
            float oy = sinPhi * cxp + cosPhi * cyp;
            Vector2 center = new Vector2(from.x + ox, from.y + oy);

            float angleBetween(Vector2 a, Vector2 b)
            {
                float dot = Mathf.Clamp(Vector2.Dot(a, b) / (a.magnitude * b.magnitude + 1e-8f), -1f, 1f);
                float angle = Mathf.Acos(dot);
                if (a.x * b.y - a.y * b.x < 0) angle = -angle;
                return angle;
            }

            Vector2 v1 = new Vector2((x1 - cxp) / rx, (y1 - cyp) / ry);
            Vector2 v2 = new Vector2((-x1 - cxp) / rx, (-y1 - cyp) / ry);
            float delta = angleBetween(v1, v2);
            if (!sweep && delta > 0) delta -= 2f * Mathf.PI;
            if (sweep && delta < 0) delta += 2f * Mathf.PI;

            const int steps = 24;
            for (int s = 1; s <= steps; s++)
            {
                float theta = delta * s / steps;
                float px = center.x + rx * (cosPhi * Mathf.Cos(theta) - sinPhi * Mathf.Sin(theta));
                float py = center.y + ry * (sinPhi * Mathf.Cos(theta) + cosPhi * Mathf.Sin(theta));
                points.Add(new Vector2(px, py));
            }
        }

        // ------------------------------------------------------------- draw --

        private static void DrawCapsule(Color32[] pixels, int size, Vector2 a, Vector2 b, float halfStroke)
        {
            // SVG y-down → texture row flip once, here.
            a = new Vector2(a.x, ViewBox - a.y);
            b = new Vector2(b.x, ViewBox - b.y);

            Vector2 min = Vector2.Min(a, b) - new Vector2(halfStroke + 1f, halfStroke + 1f);
            Vector2 max = Vector2.Max(a, b) + new Vector2(halfStroke + 1f, halfStroke + 1f);

            int x0 = Mathf.Clamp(Mathf.FloorToInt(min.x / ViewBox * size), 0, size - 1);
            int x1 = Mathf.Clamp(Mathf.CeilToInt(max.x / ViewBox * size), 0, size - 1);
            int y0 = Mathf.Clamp(Mathf.FloorToInt(min.y / ViewBox * size), 0, size - 1);
            int y1 = Mathf.Clamp(Mathf.CeilToInt(max.y / ViewBox * size), 0, size - 1);

            float scale = size / (float)ViewBox;
            Vector2 pa = a * scale;
            Vector2 pb = b * scale;
            float radiusPx = halfStroke * scale;

            Vector2 ab = pb - pa;
            float abLenSq = ab.sqrMagnitude;
            float invLenSq = abLenSq > 1e-6f ? 1f / abLenSq : 0f;

            for (int y = y0; y <= y1; y++)
            {
                for (int x = x0; x <= x1; x++)
                {
                    Vector2 p = new Vector2(x + 0.5f, y + 0.5f);
                    float t = abLenSq > 1e-6f ? Mathf.Clamp01(Vector2.Dot(p - pa, ab) * invLenSq) : 0f;
                    Vector2 closest = pa + ab * t;
                    float dist = Vector2.Distance(p, closest);
                    float coverage = Mathf.Clamp01(radiusPx - dist + 0.5f);
                    if (coverage <= 0f) continue;
                    int index = y * size + x;
                    var existing = pixels[index];
                    byte alpha = (byte)Mathf.Clamp(Mathf.Max(existing.a, coverage * 255f), 0, 255);
                    pixels[index] = new Color32(255, 255, 255, alpha);
                }
            }
        }
    }
}
