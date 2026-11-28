using System;
using System.Collections.Generic;

namespace Weft.Data
{
    /// <summary>
    /// SQLite-style cache abstraction. The production build swaps in a
    /// sqlcipher-backed implementation; the shipped implementation is
    /// in-memory. Per repo rule: <b>no secrets, tokens or payloads of record
    /// are ever written here</b> — only non-sensitive view state, cursors and
    /// layout preferences.
    /// </summary>
    public interface ILocalStore
    {
        bool TryGet(string key, out string value);
        void Set(string key, string value);
        void Delete(string key);
        IReadOnlyList<string> KeysWithPrefix(string prefix);
    }

    public sealed class InMemoryLocalStore : ILocalStore
    {
        private readonly Dictionary<string, string> _data =
            new Dictionary<string, string>(StringComparer.Ordinal);

        public bool TryGet(string key, out string value)
        {
            return _data.TryGetValue(key ?? string.Empty, out value);
        }

        public void Set(string key, string value)
        {
            if (string.IsNullOrEmpty(key)) return;
            _data[key] = value;
        }

        public void Delete(string key)
        {
            if (key != null) _data.Remove(key);
        }

        public IReadOnlyList<string> KeysWithPrefix(string prefix)
        {
            var result = new List<string>(4);
            foreach (var pair in _data)
            {
                if (prefix == null || pair.Key.StartsWith(prefix, StringComparison.Ordinal))
                {
                    result.Add(pair.Key);
                }
            }
            return result;
        }
    }
}
