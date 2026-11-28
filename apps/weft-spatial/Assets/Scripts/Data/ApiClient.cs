using System;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;
using Weft.Core;

namespace Weft.Data
{
    /// <summary>Result of a REST call. Never throws on transport failure.</summary>
    public struct ApiResult
    {
        public bool Ok;
        public long Status;
        public JsonNode Body;
        public WeftError Error;
        public string CorrelationId;

        public static ApiResult Fail(WeftError error, string correlationId)
        {
            return new ApiResult { Ok = false, Error = error, CorrelationId = correlationId };
        }
    }

    /// <summary>
    /// REST client for the /api/v1 contract in @weft/api-contracts. Every
    /// request carries an X-Correlation-Id (req_-prefixed); every error
    /// response is normalized to <see cref="WeftError"/>. No credentials are
    /// ever persisted or logged.
    /// </summary>
    public sealed class ApiClient
    {
        private static long _correlationCounter;

        private readonly Config _config;
        private readonly CoroutineRunner _runner;

        public ApiClient(Config config, CoroutineRunner runner)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _runner = runner;
        }

        public static string NewCorrelationId()
        {
            _correlationCounter++;
            return "req_" + Guid.NewGuid().ToString("N").Substring(0, 22) + _correlationCounter.ToString("X4");
        }

        public async Task<ApiResult> HealthAsync()
        {
            return await GetAsync("/platform/health");
        }

        public async Task<ApiResult> GetAsync(string path)
        {
            return await SendAsync(UnityWebRequest.kHttpVerbGET, path, null);
        }

        public async Task<ApiResult> PostAsync(string path, JsonNode body)
        {
            byte[] payload = body != null ? Encoding.UTF8.GetBytes(body.ToString()) : null;
            return await SendAsync(UnityWebRequest.kHttpVerbPOST, path, payload);
        }

        public async Task<ApiResult> PostAsync(string path, string body)
        {
            byte[] payload = body != null ? Encoding.UTF8.GetBytes(body) : null;
            return await SendAsync(UnityWebRequest.kHttpVerbPOST, path, payload);
        }

        private async Task<ApiResult> SendAsync(string verb, string path, byte[] payload)
        {
            var correlationId = NewCorrelationId();
            string url = _config.BaseUrl + "/api/v1" + path;
            var request = new UnityWebRequest(url, verb);
            if (payload != null)
            {
                request.uploadHandler = new UploadHandlerRaw(payload);
                request.SetRequestHeader("Content-Type", "application/json");
            }
            request.downloadHandler = new DownloadHandlerBuffer();
            request.timeout = _config.ConnectTimeoutSeconds;
            request.SetRequestHeader("Accept", "application/json");
            request.SetRequestHeader("X-Correlation-Id", correlationId);
            if (!string.IsNullOrEmpty(_config.DevAuthToken))
            {
                request.SetRequestHeader("Authorization", "Bearer " + _config.DevAuthToken);
            }

            try
            {
                var operation = request.SendWebRequest();
                while (!operation.isDone)
                {
                    await Task.Yield();
                }

                if (request.result == UnityWebRequest.Result.Success)
                {
                    var bodyNode = ParseBody(request.downloadHandler.text);
                    return new ApiResult { Ok = true, Status = request.responseCode, Body = bodyNode, CorrelationId = correlationId };
                }

                var error = ExtractErrorEnvelope(request.downloadHandler?.text);
                if (error == null)
                {
                    error = new WeftError
                    {
                        Code = ClassifyTransport(request.result),
                        Severity = WeftSeverity.Error,
                        Message = request.error ?? "transport failure",
                        OccurredAt = DateTime.UtcNow.ToString("o"),
                        Retryable = request.result == UnityWebRequest.Result.ConnectionError
                    };
                }
                if (string.IsNullOrEmpty(error.CorrelationId)) error.CorrelationId = correlationId;
                return ApiResult.Fail(error, correlationId);
            }
            catch (Exception ex)
            {
                return ApiResult.Fail(new WeftError
                {
                    Code = "WEFT-PLATFORM-001",
                    Severity = WeftSeverity.Error,
                    Message = ex.Message,
                    OccurredAt = DateTime.UtcNow.ToString("o"),
                    Retryable = true
                }, correlationId);
            }
            finally
            {
                request.Dispose();
            }
        }

        private static JsonNode ParseBody(string text)
        {
            return JsonNode.TryParse(text, out var node) ? node : null;
        }

        private static string ClassifyTransport(UnityWebRequest.Result result)
        {
            switch (result)
            {
                case UnityWebRequest.Result.ConnectionError: return "WEFT-SYNC-001";
                case UnityWebRequest.Result.ProtocolError: return "WEFT-SYNC-002";
                default: return "WEFT-PLATFORM-001";
            }
        }

        /// <summary>Accepts either <c>{"error":{...}}</c> or a bare payload.</summary>
        private static WeftError ExtractErrorEnvelope(string text)
        {
            if (string.IsNullOrEmpty(text)) return null;
            if (!JsonNode.TryParse(text, out var node)) return null;
            var errorNode = node.Get("error") ?? node;
            if (errorNode.Get("code") == null) return null;
            return WeftError.FromJson(errorNode);
        }
    }
}
