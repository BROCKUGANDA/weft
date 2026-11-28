using System;

namespace Weft.Core
{
    /// <summary>
    /// Environment-driven configuration. Never embeds secrets: the dev token is
    /// a developer-machine convenience for local debugging only and production
    /// uses the OIDC session exchange (POST /api/v1/auth/sessions).
    /// </summary>
    public sealed class Config
    {
        public const string ApiPathPrefix = "/api/v1";
        public const string StreamPath = "/api/v1/stream";

        public string BaseUrl { get; private set; } = "http://localhost:8080";
        public string StreamUrl { get; private set; } = "ws://localhost:8080/api/v1/stream";
        public string OrganizationId { get; private set; } = string.Empty;
        public bool DemoMode { get; private set; }
        /// <summary>Development-only bearer token. Never persisted to LocalStore.</summary>
        public string DevAuthToken { get; private set; } = string.Empty;
        public int ConnectTimeoutSeconds { get; private set; } = 10;
        public string EnvironmentLabel { get; private set; } = "LIVE";

        public static Config Load()
        {
            var cfg = new Config();
            cfg.BaseUrl = ReadString("WEFT_API_BASE_URL", "http://localhost:8080");
            if (cfg.BaseUrl.EndsWith("/", StringComparison.Ordinal))
                cfg.BaseUrl = cfg.BaseUrl.TrimEnd('/');
            cfg.StreamUrl = ReadString("WEFT_WS_URL", DeriveStreamUrl(cfg.BaseUrl));
            cfg.OrganizationId = ReadString("WEFT_ORGANIZATION_ID", string.Empty);
            cfg.DemoMode = ReadBool("WEFT_DEMO_MODE", false);
            cfg.DevAuthToken = ReadString("WEFT_DEV_AUTH_TOKEN", string.Empty);
            cfg.ConnectTimeoutSeconds = ReadInt("WEFT_CONNECT_TIMEOUT_S", 10);
            cfg.EnvironmentLabel = cfg.DemoMode ? "SIMULATION" : "LIVE";
            return cfg;
        }

        private static string DeriveStreamUrl(string baseUrl)
        {
            string scheme = baseUrl.StartsWith("https", StringComparison.Ordinal) ? "wss" : "ws";
            string host = baseUrl.StartsWith("https", StringComparison.Ordinal)
                ? baseUrl.Substring(8)
                : baseUrl.StartsWith("http", StringComparison.Ordinal)
                    ? baseUrl.Substring(7)
                    : baseUrl;
            return scheme + "://" + host + StreamPath;
        }

        private static string ReadString(string key, string fallback)
        {
            try
            {
                var value = Environment.GetEnvironmentVariable(key);
                return string.IsNullOrEmpty(value) ? fallback : value;
            }
            catch (Exception)
            {
                return fallback;
            }
        }

        private static bool ReadBool(string key, bool fallback)
        {
            var value = ReadString(key, null);
            if (value == null) return fallback;
            return value.Equals("1", StringComparison.Ordinal)
                || value.Equals("true", StringComparison.OrdinalIgnoreCase);
        }

        private static int ReadInt(string key, int fallback)
        {
            var value = ReadString(key, null);
            return value != null && int.TryParse(value, out var parsed) && parsed > 0 ? parsed : fallback;
        }
    }
}
