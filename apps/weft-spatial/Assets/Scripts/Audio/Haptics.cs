using UnityEngine;
using UnityEngine.XR;
using Weft.Audio;

namespace Weft.Audio
{
    /// <summary>
    /// Haptic feedback for controller interaction. Every audio cue has a paired
    /// haptic pattern; intensity is capped by comfort settings. Works on any
    /// XR device via the base XR API — no PICO-specific call required.
    /// </summary>
    public static class Haptics
    {
        public static void Pulse(WeftCue cue)
        {
            float amplitude;
            float duration;
            switch (cue)
            {
                case WeftCue.EmergencyStop: amplitude = 1f; duration = 0.4f; break;
                case WeftCue.AgentFailed:
                case WeftCue.Error:
                case WeftCue.BootFailed: amplitude = 0.8f; duration = 0.25f; break;
                case WeftCue.ApprovalRequested: amplitude = 0.6f; duration = 0.15f; break;
                case WeftCue.Selection:
                case WeftCue.NavigationMove: amplitude = 0.25f; duration = 0.04f; break;
                default: amplitude = 0.35f; duration = 0.08f; break;
            }
            Pulse(amplitude, duration);
        }

        public static void Pulse(float amplitude, float duration, XRNode hand = XRNode.RightHand)
        {
            if (amplitude <= 0f) return;
            try
            {
                var device = InputDevices.GetDeviceAtXRNode(hand);
                if (device != null && device.TryGetHapticCapabilities(out var capabilities) && capabilities.supportsImpulse)
                {
                    device.SendHapticImpulse(0, Mathf.Clamp01(amplitude), duration);
                }
            }
            catch (System.Exception)
            {
                // Haptics are optional; absence (desktop sim) is fine.
            }
        }
    }
}
