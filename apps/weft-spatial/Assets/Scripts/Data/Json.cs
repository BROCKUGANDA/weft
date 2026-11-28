using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Weft.Data
{
    public sealed class WeftJsonException : Exception
    {
        public WeftJsonException(string message, int position)
            : base(message + " (at " + position + ")") { }
    }

    public enum JsonKind { Null, Bool, Number, String, Array, Object }

    /// <summary>
    /// Dependency-free JSON value. Unity's runtime profile has no
    /// System.Text.Json and external DLLs were not permitted in this
    /// environment (README §8); this parser mirrors the envelope shapes of
    /// @weft/shared-types and is test-locked in the EditMode suite.
    /// Parsed objects retain insertion order for stable re-serialization.
    /// </summary>
    public sealed class JsonNode
    {
        public JsonKind Kind;

        private bool _bool;
        private double _number;
        private string _string;
        private List<JsonNode> _items;
        private List<KeyValuePair<string, JsonNode>> _members;

        // ------------------------------------------------------------ parse --

        public static bool TryParse(string source, out JsonNode result)
        {
            result = null;
            if (string.IsNullOrEmpty(source)) return false;
            try
            {
                result = Parse(source);
                return true;
            }
            catch (WeftJsonException)
            {
                return false;
            }
        }

        public static JsonNode Parse(string source)
        {
            if (source == null) throw new WeftJsonException("null input", 0);
            var parser = new Parser(source);
            var node = parser.ParseValue();
            parser.SkipWhitespace();
            if (!parser.AtEnd) throw new WeftJsonException("trailing content", parser.Position);
            return node;
        }

        private sealed class Parser
        {
            private readonly string _src;
            public int Position;

            public Parser(string src) { _src = src; }

            public bool AtEnd => Position >= _src.Length;
            private char Current => _src[Position];

            public void SkipWhitespace()
            {
                while (!AtEnd && char.IsWhiteSpace(_src[Position])) Position++;
            }

            public JsonNode ParseValue()
            {
                SkipWhitespace();
                if (AtEnd) throw new WeftJsonException("unexpected end", Position);
                char c = Current;
                switch (c)
                {
                    case '{': return ParseObject();
                    case '[': return ParseArray();
                    case '"': return new JsonNode { Kind = JsonKind.String, _string = ParseString() };
                    case 't': ExpectLiteral("true"); return new JsonNode { Kind = JsonKind.Bool, _bool = true };
                    case 'f': ExpectLiteral("false"); return new JsonNode { Kind = JsonKind.Bool, _bool = false };
                    case 'n': ExpectLiteral("null"); return new JsonNode { Kind = JsonKind.Null };
                    default: return ParseNumber();
                }
            }

            private void ExpectLiteral(string literal)
            {
                if (Position + literal.Length > _src.Length ||
                    string.CompareOrdinal(_src, Position, literal, 0, literal.Length) != 0)
                {
                    throw new WeftJsonException("bad literal", Position);
                }
                Position += literal.Length;
            }

            private JsonNode ParseObject()
            {
                Position++; // {
                var node = new JsonNode { Kind = JsonKind.Object, _members = new List<KeyValuePair<string, JsonNode>>(8) };
                SkipWhitespace();
                if (!AtEnd && Current == '}') { Position++; return node; }
                while (true)
                {
                    SkipWhitespace();
                    if (AtEnd || Current != '"') throw new WeftJsonException("expected key", Position);
                    var key = ParseString();
                    SkipWhitespace();
                    if (AtEnd || Current != ':') throw new WeftJsonException("expected ':'", Position);
                    Position++;
                    var value = ParseValue();
                    node._members.Add(new KeyValuePair<string, JsonNode>(key, value));
                    SkipWhitespace();
                    if (AtEnd) throw new WeftJsonException("unterminated object", Position);
                    if (Current == ',') { Position++; continue; }
                    if (Current == '}') { Position++; return node; }
                    throw new WeftJsonException("expected ',' or '}'", Position);
                }
            }

            private JsonNode ParseArray()
            {
                Position++; // [
                var node = new JsonNode { Kind = JsonKind.Array, _items = new List<JsonNode>(8) };
                SkipWhitespace();
                if (!AtEnd && Current == ']') { Position++; return node; }
                while (true)
                {
                    node._items.Add(ParseValue());
                    SkipWhitespace();
                    if (AtEnd) throw new WeftJsonException("unterminated array", Position);
                    if (Current == ',') { Position++; continue; }
                    if (Current == ']') { Position++; return node; }
                    throw new WeftJsonException("expected ',' or ']'", Position);
                }
            }

            private string ParseString()
            {
                Position++; // opening quote
                var sb = new StringBuilder(32);
                while (true)
                {
                    if (AtEnd) throw new WeftJsonException("unterminated string", Position);
                    char c = _src[Position++];
                    if (c == '"') return sb.ToString();
                    if (c == '\\')
                    {
                        if (AtEnd) throw new WeftJsonException("bad escape", Position);
                        char esc = _src[Position++];
                        switch (esc)
                        {
                            case '"': sb.Append('"'); break;
                            case '\\': sb.Append('\\'); break;
                            case '/': sb.Append('/'); break;
                            case 'b': sb.Append('\b'); break;
                            case 'f': sb.Append('\f'); break;
                            case 'n': sb.Append('\n'); break;
                            case 'r': sb.Append('\r'); break;
                            case 't': sb.Append('\t'); break;
                            case 'u':
                                if (Position + 4 > _src.Length) throw new WeftJsonException("bad unicode", Position);
                                sb.Append((char)int.Parse(_src.Substring(Position, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
                                Position += 4;
                                break;
                            default: throw new WeftJsonException("unknown escape", Position);
                        }
                    }
                    else
                    {
                        sb.Append(c);
                    }
                }
            }

            private JsonNode ParseNumber()
            {
                int start = Position;
                if (!AtEnd && (Current == '-' || Current == '+')) Position++;
                while (!AtEnd && (char.IsDigit(Current) || Current == '.' || Current == 'e' || Current == 'E' || Current == '-' || Current == '+'))
                {
                    Position++;
                }
                var token = _src.Substring(start, Position - start);
                if (!double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out var value))
                {
                    throw new WeftJsonException("bad number", start);
                }
                return new JsonNode { Kind = JsonKind.Number, _number = value };
            }
        }

        // -------------------------------------------------------- accessors --

        public bool BoolValue => Kind == JsonKind.Bool && _bool;
        public double NumberValue => Kind == JsonKind.Number ? _number : 0d;
        public string StringValue => Kind == JsonKind.String ? _string : null;

        public int Count => Kind == JsonKind.Array ? _items.Count : Kind == JsonKind.Object ? _members.Count : 0;

        public JsonNode Child(int index) =>
            Kind == JsonKind.Array && _items != null && index >= 0 && index < _items.Count ? _items[index] : null;

        public JsonNode Get(string key)
        {
            if (Kind != JsonKind.Object || _members == null) return null;
            for (int i = 0; i < _members.Count; i++)
            {
                if (string.Equals(_members[i].Key, key, StringComparison.Ordinal)) return _members[i].Value;
            }
            return null;
        }

        /// <summary>Ordered member access for object nodes (insertion order).</summary>
        public KeyValuePair<string, JsonNode> Member(int index)
        {
            if (Kind != JsonKind.Object || _members == null || index < 0 || index >= _members.Count)
            {
                return default;
            }
            return _members[index];
        }

        public string Str(string key, string fallback = null)
        {
            var n = Get(key);
            return n != null && n.Kind == JsonKind.String ? n._string : fallback;
        }

        public double Num(string key, double fallback = 0d)
        {
            var n = Get(key);
            return n != null && n.Kind == JsonKind.Number ? n._number : fallback;
        }

        public int Int(string key, int fallback = 0)
        {
            var n = Get(key);
            return n != null && n.Kind == JsonKind.Number ? (int)n._number : fallback;
        }

        public long Long(string key, long fallback = 0)
        {
            var n = Get(key);
            return n != null && n.Kind == JsonKind.Number ? (long)n._number : fallback;
        }

        public bool Bool(string key, bool fallback = false)
        {
            var n = Get(key);
            return n != null && n.Kind == JsonKind.Bool ? n._bool : fallback;
        }

        // -------------------------------------------------------- creation --

        public static JsonNode Object()
        {
            return new JsonNode { Kind = JsonKind.Object, _members = new List<KeyValuePair<string, JsonNode>>(8) };
        }

        public static JsonNode Array()
        {
            return new JsonNode { Kind = JsonKind.Array, _items = new List<JsonNode>(8) };
        }

        public static JsonNode FromString(string value)
        {
            return new JsonNode { Kind = JsonKind.String, _string = value ?? string.Empty };
        }

        public static JsonNode FromNumber(double value)
        {
            return new JsonNode { Kind = JsonKind.Number, _number = value };
        }

        public static JsonNode FromBool(bool value)
        {
            return new JsonNode { Kind = JsonKind.Bool, _bool = value };
        }

        public void Set(string key, JsonNode value)
        {
            if (Kind != JsonKind.Object) return;
            _members ??= new List<KeyValuePair<string, JsonNode>>(4);
            _members.Add(new KeyValuePair<string, JsonNode>(key, value ?? new JsonNode { Kind = JsonKind.Null }));
        }

        public void Add(JsonNode value)
        {
            if (Kind != JsonKind.Array) return;
            _items ??= new List<JsonNode>(4);
            _items.Add(value ?? new JsonNode { Kind = JsonKind.Null });
        }

        public void AddRange(IReadOnlyList<JsonNode> values)
        {
            if (values == null) return;
            for (int i = 0; i < values.Count; i++) Add(values[i]);
        }

        // ---------------------------------------------------------- write --

        public void Write(StringBuilder sb)
        {
            switch (Kind)
            {
                case JsonKind.Null: sb.Append("null"); break;
                case JsonKind.Bool: sb.Append(_bool ? "true" : "false"); break;
                case JsonKind.Number: WriteNumber(sb); break;
                case JsonKind.String: WriteEscaped(sb, _string ?? string.Empty); break;
                case JsonKind.Array:
                    sb.Append('[');
                    if (_items != null)
                    {
                        for (int i = 0; i < _items.Count; i++)
                        {
                            if (i > 0) sb.Append(',');
                            _items[i].Write(sb);
                        }
                    }
                    sb.Append(']');
                    break;
                case JsonKind.Object:
                    sb.Append('{');
                    if (_members != null)
                    {
                        for (int i = 0; i < _members.Count; i++)
                        {
                            if (i > 0) sb.Append(',');
                            WriteEscaped(sb, _members[i].Key);
                            sb.Append(':');
                            _members[i].Value.Write(sb);
                        }
                    }
                    sb.Append('}');
                    break;
            }
        }

        public override string ToString()
        {
            var sb = new StringBuilder(128);
            Write(sb);
            return sb.ToString();
        }

        private void WriteNumber(StringBuilder sb)
        {
            double d = _number;
            if (d == Math.Floor(d) && !double.IsInfinity(d) && Math.Abs(d) < 9.0e15)
            {
                sb.Append(((long)d).ToString(CultureInfo.InvariantCulture));
            }
            else
            {
                sb.Append(d.ToString("R", CultureInfo.InvariantCulture));
            }
        }

        private static void WriteEscaped(StringBuilder sb, string value)
        {
            sb.Append('"');
            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 32)
                        {
                            sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        }
                        else
                        {
                            sb.Append(c);
                        }
                        break;
                }
            }
            sb.Append('"');
        }
    }
}
