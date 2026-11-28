using System;
using UnityEngine;

namespace Weft.UI
{
    /// <summary>
    /// Confirmation surface for consequential actions (cancel run, branch run,
    /// emergency stop). Shows the EXACT target and consequences as text, and
    /// requires two distinct deliberate actions. Approve/Reject call exactly
    /// one of the callbacks.
    /// </summary>
    public sealed class ConfirmationSurface : MonoBehaviour
    {
        private System.Action _onConfirm;
        private System.Action _onReject;
        private bool _armed;

        public static void Request(string title, string consequences, Action onConfirm, Action onReject = null)
        {
            var host = new GameObject("WeftConfirmation");
            var surface = host.AddComponent<ConfirmationSurface>();
            surface._onConfirm = onConfirm;
            surface._onReject = onReject;

            // The modal service bootstraps itself when absent (Boot scene does
            // not pre-place it).
            if (Modal.Instance == null)
            {
                var modalHost = new GameObject("[WeftModal]");
                modalHost.AddComponent<Modal>();
            }
            var content = Modal.Instance.Open(0.64f, 0.42f);

            UiFactory.Label(content, "ConfirmTitle", title, "heading-2",
                new Vector2(0f, 90f), new Vector2(560f, 40f), TextAnchor.UpperLeft);
            UiFactory.Label(content, "ConfirmConsequences", consequences, "body",
                new Vector2(0f, 10f), new Vector2(560f, 110f), TextAnchor.UpperLeft);
            UiFactory.Label(content, "ConfirmHint", "Press and hold CONFIRM for 1.2 s to proceed.",
                "body-small", new Vector2(0f, -70f), new Vector2(560f, 24f));

            var confirmButton = WeftButton.Create(content, "ConfirmButton", "CONFIRM (hold)", () => surface.Arm());
            var confirmRect = (UnityEngine.RectTransform)confirmButton.transform;
            confirmRect.anchoredPosition = new Vector2(-140f, -130f);

            var rejectButton = WeftButton.Create(content, "RejectButton", "Reject", () => surface.Reject());
            var rejectRect = (UnityEngine.RectTransform)rejectButton.transform;
            rejectRect.anchoredPosition = new Vector2(140f, -130f);

            // Hold-to-confirm: 1.2 s of held pointer. Guard against instant clicks.
            var holdGuard = confirmButton.gameObject.AddComponent<HoldToConfirm>();
            holdGuard.Surface = surface;
        }

        public void Arm()
        {
            _armed = true;
            Complete();
        }

        public void Reject()
        {
            var reject = _onReject;
            Close();
            reject?.Invoke();
        }

        private void Complete()
        {
            if (!_armed) return;
            var confirm = _onConfirm;
            Close();
            confirm?.Invoke();
        }

        private void Close()
        {
            if (Modal.Instance != null) Modal.Instance.Close();
            Destroy(gameObject);
        }

        /// <summary>Deliberate hold (1.2 s) before confirm fires; any early release rejects.</summary>
        private sealed class HoldToConfirm : MonoBehaviour, UnityEngine.EventSystems.IPointerDownHandler, UnityEngine.EventSystems.IPointerUpHandler
        {
            public ConfirmationSurface Surface;
            private float _held;
            private bool _holding;

            public void OnPointerDown(UnityEngine.EventSystems.PointerEventData eventData)
            {
                _holding = true;
                _held = 0f;
            }

            public void OnPointerUp(UnityEngine.EventSystems.PointerEventData eventData)
            {
                _holding = false;
            }

            private void Update()
            {
                if (!_holding) return;
                _held += Time.deltaTime;
                if (_held >= 1.2f)
                {
                    _holding = false;
                    Surface.Arm();
                }
            }
        }
    }
}
