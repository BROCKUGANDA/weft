using System;
using System.Reflection;
using UnityEngine;
using UnityEngine.XR;

namespace Weft.Core
{
    public enum PlatformMode { DesktopSimulated, OpenXRGeneric, PicoHeadset }

    /// <summary>
    /// Detects the platform the app is actually running on and degrades
    /// gracefully: if the PICO Unity Integration SDK is absent (it is
    /// RELEASE-TO-CONFIRM, see README §3) or no XR device is active, the rig
    /// falls back to a desktop-simulated camera and explicit on-screen labels.
    /// Nothing in the app hard-requires the PICO package.
    /// </summary>
    public static class PicoPlatformAdapter
    {
        private static PlatformMode _mode = PlatformMode.DesktopSimulated;
        private static bool _detected;
        private static string _sdkVersion = string.Empty;
        private static string _openxrRuntimeName = string.Empty;

        public static PlatformMode Mode => _mode;
        public static string SdkVersion => _sdkVersion;
        public static string OpenXrRuntimeName => _openxrRuntimeName;
        public static bool IsDesktopSimulated => _mode == PlatformMode.DesktopSimulated;

        public static PlatformMode Detect()
        {
            if (_detected) return _mode;

            _openxrRuntimeName = XRSettings.loadedXRSubsystemName ?? string.Empty;
            bool xrActive = XRSettings.isDeviceActive || !string.IsNullOrEmpty(_openxrRuntimeName);

            if (xrActive && TryFindPicoSdk())
            {
                _mode = PlatformMode.PicoHeadset;
            }
            else if (xrActive)
            {
                _mode = PlatformMode.OpenXRGeneric;
            }
            else
            {
                _mode = PlatformMode.DesktopSimulated;
            }

            _detected = true;
            return _mode;
        }

        /// <summary>
        /// Looks for the PICO Integration SDK assemblies via reflection. The
        /// exact type surface is RELEASE-TO-CONFIRM, so detection is by
        /// assembly-name and never by hard-typed reference.
        /// </summary>
        private static bool TryFindPicoSdk()
        {
            try
            {
                var assemblies = AppDomain.CurrentDomain.GetAssemblies();
                for (int i = 0; i < assemblies.Length; i++)
                {
                    var name = assemblies[i].GetName().Name;
                    if (name != null &&
                        (name.StartsWith("PICO", StringComparison.OrdinalIgnoreCase) ||
                         name.StartsWith("com.picoxr", StringComparison.OrdinalIgnoreCase)))
                    {
                        _sdkVersion = assemblies[i].GetName().Version.ToString();
                        return true;
                    }
                }
                // PICO SDK ships a native plugin; if the managed probe failed
                // but OpenXR reports the PICO runtime, treat it as present.
                if (!string.IsNullOrEmpty(_openxrRuntimeName) &&
                    _openxrRuntimeName.IndexOf("pico", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return true;
                }
            }
            catch (Exception ex)
            {
                // Detection must never throw; absence is a supported state.
                Debug.Log($"[PicoPlatformAdapter] PICO SDK probe failed: {ex.Message}");
            }
            return false;
        }

        /// <summary>Explicit UI label. Desktop simulation is always labelled.</summary>
        public static string PlatformBadge()
        {
            switch (_mode)
            {
                case PlatformMode.PicoHeadset: return "PICO OS · " + SdkVersion;
                case PlatformMode.OpenXRGeneric: return "OPENXR · " + _openxrRuntimeName;
                default: return "SIMULATED PLATFORM — DESKTOP RIG";
            }
        }

        public static void Reset()
        {
            _detected = false;
            _mode = PlatformMode.DesktopSimulated;
            _sdkVersion = string.Empty;
            _openxrRuntimeName = string.Empty;
        }
    }
}
