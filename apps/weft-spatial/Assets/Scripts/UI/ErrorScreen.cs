using System;
using UnityEngine;
using Weft.Core;

namespace Weft.UI
{
    /// <summary>
    /// Full recovery screen: diagnostic reference (stage + code), message and a
    /// real Retry action. Used by the boot recovery flow and LoadingSequence.
    /// </summary>
    public sealed class ErrorScreen : MonoBehaviour
    {
        private static ErrorScreen _instance;
        private Action _retry;

        public static void Show(string diagnosticRef, string message, Action retry)
        {
            if (_instance != null) _instance.Clear();

            var host = new GameObject("[WeftErrorScreen]");
            DontDestroyOnLoad(host);
            var screen = host.AddComponent<ErrorScreen>();
            _instance = screen;
            screen._retry = retry;
            screen.Build(diagnosticRef, message);
        }

        private void Build(string diagnosticRef, string message)
        {
            var root = new GameObject("ErrorRoot");
            root.transform.SetParent(transform, false);
            var canvas = UiFactory.Canvas(root, 0.7f, 0.4f, 120);
            canvas.worldCamera = Camera.main;
            var canvasRect = (RectTransform)canvas.transform;

            UiFactory.Backing(canvas.transform, "ErrorBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);
            UiFactory.Glyph(canvas.transform, "ErrorGlyph", "states", "failure",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 60f), new Vector2(36f, 36f),
                ThemeManager.Instance.Active != null ? ThemeManager.Instance.Active.critical : Color.red);

            UiFactory.Label(canvas.transform, "ErrorTitle", "WEFT could not finish starting", "heading-2",
                new Vector2(0f, 40f), new Vector2(canvasRect.sizeDelta.x - 40f, 36f), TextAnchor.MiddleCenter);
            UiFactory.Label(canvas.transform, "ErrorMessage", message, "body",
                new Vector2(0f, -6f), new Vector2(canvasRect.sizeDelta.x - 60f, 70f), TextAnchor.UpperLeft);
            UiFactory.Label(canvas.transform, "DiagnosticRef", "Diagnostic reference: " + diagnosticRef, "diagnostic",
                new Vector2(0f, -80f), new Vector2(canvasRect.sizeDelta.x - 60f, 24f), TextAnchor.MiddleCenter);
            UiFactory.Label(canvas.transform, "ErrorCaption", "Other components are isolated; nothing was fabricated to hide this failure.",
                "caption", new Vector2(0f, -104f), new Vector2(canvasRect.sizeDelta.x - 60f, 22f), TextAnchor.MiddleCenter);

            var camera = Camera.main;
            if (camera != null)
            {
                root.transform.position = camera.transform.position + camera.transform.forward * 1.0f;
                root.transform.rotation = Quaternion.LookRotation(camera.transform.forward, Vector3.up);
            }

            var retryButton = WeftButton.Create(canvas.transform, "RetryButton", "Retry", Retry);
            var retryRect = (RectTransform)retryButton.transform;
            retryRect.anchoredPosition = new Vector2(0f, -140f);
        }

        public void SetRetry(Action retry)
        {
            _retry = retry;
        }

        private void Retry()
        {
            var retry = _retry;
            Clear();
            retry?.Invoke();
        }

        public void Clear()
        {
            Destroy(gameObject);
            if (_instance == this) _instance = null;
        }

        /// <summary>Wired by WeftApp on boot failure: Retry re-runs the boot sequence.</summary>
        public static void AttachRetry(WeftApp app)
        {
            if (_instance != null) _instance._retry = app.RestartBoot;
        }
    }
}
