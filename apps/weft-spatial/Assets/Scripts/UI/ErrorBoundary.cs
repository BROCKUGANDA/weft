using System;
using UnityEngine;
using Weft.Core;

namespace Weft.UI
{
    /// <summary>
    /// Error boundary per repo rule 9: one component's failure never crashes
    /// another environment. Subscribes to unhandled exceptions in its zone and
    /// renders an inline failure card with the diagnostic reference.
    /// </summary>
    public sealed class ErrorBoundary : MonoBehaviour
    {
        private static ErrorBoundary _instance;

        private WeftError _lastError;
        private GameObject _card;

        public static void Capture(WeftError error, string zone)
        {
            if (_instance == null)
            {
                var host = new GameObject("[WeftErrorBoundary]");
                DontDestroyOnLoad(host);
                _instance = host.AddComponent<ErrorBoundary>();
            }
            _instance.OnCapture(error, zone);
        }

        private void Awake()
        {
            if (_instance != null && _instance != this)
            {
                Destroy(gameObject);
                return;
            }
            _instance = this;
            DontDestroyOnLoad(gameObject);
            Application.logMessageReceived += OnLogMessage;
        }

        private void OnDestroy()
        {
            Application.logMessageReceived -= OnLogMessage;
        }

        private void OnLogMessage(string condition, string stackTrace, LogType type)
        {
            // Only uncaught exceptions escalate to the boundary card.
            if (type != LogType.Exception) return;
            OnCapture(new WeftError
            {
                Code = "WEFT-PLATFORM-002",
                Severity = Data.WeftSeverity.Error,
                Message = condition,
                OccurredAt = DateTime.UtcNow.ToString("o"),
                Retryable = true
            }, "runtime");
        }

        public void OnCapture(WeftError error, string zone)
        {
            _lastError = error;
            Render(zone);
        }

        private void Render(string zone)
        {
            if (_card == null)
            {
                _card = new GameObject("WeftErrorCard");
                DontDestroyOnLoad(_card);
                var canvas = UiFactory.Canvas(_card, 0.5f, 0.2f, 110);
                canvas.worldCamera = Camera.main;
                var canvasRect = (RectTransform)canvas.transform;
                UiFactory.Backing(canvas.transform, "ErrorBacking", Vector2.zero, canvasRect.sizeDelta,
                    ThemeManager.Instance.PanelMaterial);
                var camera = Camera.main;
                if (camera != null)
                {
                    _card.transform.position = camera.transform.position + camera.transform.forward * 0.9f;
                    _card.transform.rotation = Quaternion.LookRotation(camera.transform.forward, Vector3.up);
                }
            }

            var body = _card.GetComponentInChildren<TMPro.TextMeshProUGUI>();
            if (body == null)
            {
                body = UiFactory.Label(_card.transform, "ErrorText", string.Empty, "body-small",
                    Vector2.zero, new Vector2(460f, 160f));
            }

            var error = _lastError;
            body.SetText(
                "A component failed (" + zone + ") — other surfaces keep working.\n" +
                (error != null ? error.Code + " " + error.Message : "Unknown failure") + "\n" +
                (error != null && error.Retryable ? "Retryable." : "Not retryable — check diagnostics."));
        }
    }
}
