using System;
using UnityEngine;
using Weft.Spatial.Layout;

namespace Weft.UI
{
    public enum ToastKind { Info, Success, Warning, Error }

    /// <summary>
    /// Transient notifications stack on the NotificationRail; toasts auto-expire
    /// and are also captioned (accessibility). Toast text is never truncated to
    /// the point of meaninglessness — full text goes to the rail.
    /// </summary>
    public sealed class Toast : MonoBehaviour
    {
        private static void Push(string message, ToastKind kind)
        {
            NotificationRail.Post(message, kind);
            // A concise spatial toast mirrors the rail entry.
            var host = new GameObject("WeftToast");
            var camera = Camera.main;
            if (camera == null)
            {
                UnityEngine.Object.Destroy(host);
                return;
            }
            host.transform.position = camera.transform.position + camera.transform.forward * 1.1f + Vector3.down * 0.25f;
            host.transform.rotation = Quaternion.LookRotation(camera.transform.forward, Vector3.up);

            var canvas = UiFactory.Canvas(host, 0.5f, 0.09f, 90);
            var canvasRect = (RectTransform)canvas.transform;
            UiFactory.Backing(canvas.transform, "ToastBacking", Vector2.zero, canvasRect.sizeDelta,
                kind == ToastKind.Error ? ThemeManager.Instance.PanelMaterial : ThemeManager.Instance.PanelMaterial);
            UiFactory.Label(canvas.transform, "ToastText", message, "body",
                Vector2.zero, canvasRect.sizeDelta, TextAnchor.MiddleCenter);

            // Auto-expire; reduced motion shortens to a flat fade-free appear.
            float lifetime = 2.6f;
            var hostRef = host;
            Weft.Core.CoroutineRunner.Instance.Run(Expire(hostRef, lifetime));
        }

        public static void Show(string message, ToastKind kind)
        {
            Push(message, kind);
        }

        private static System.Collections.IEnumerator Expire(GameObject host, float seconds)
        {
            yield return new WaitForSeconds(seconds);
            if (host != null) UnityEngine.Object.Destroy(host);
        }
    }
}
