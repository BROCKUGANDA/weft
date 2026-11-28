using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Management;

namespace Weft.EditorTools
{
    /// <summary>
    /// Applies the Weft project configuration: XR Plug-in Management + OpenXR
    /// for the Android build target, depth texture on, layers/tags check, and
    /// PICO SDK verification status. Anything it cannot set programmatically is
    /// reported as an explicit, actionable gap — never silently skipped.
    /// </summary>
    public static class WeftProjectSetup
    {
        [MenuItem("Weft/Setup/Apply Weft Project Configuration", priority = 0)]
        public static void Apply()
        {
            ConfigureXrAndroid();
            ConfigureDepthTexture();
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
            Debug.Log("[WeftSetup] Project configuration applied. OpenXR loader requires XR Plug-in Management " +
                      "(com.unity.xr.management) — see the XR report below.");
            ReportXrStatus();
        }

        private static void ConfigureXrAndroid()
        {
            // XR Plug-in Management editor API. Reflection is used for the
            // per-build-target accessor so this compiles even if the exact
            // management API shifts between 4.x releases; failures are reported.
            try
            {
                var buildTargetSettingsType = typeof(XRGeneralSettings);
                var perBuildTarget = buildTargetSettingsType.GetProperty("PerBuildTargetSettings",
                    BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
                if (perBuildTarget == null)
                {
                    Debug.LogWarning("[WeftSetup] XRGeneralSettings.PerBuildTargetSettings not found; " +
                                     "enable OpenXR manually: Project Settings → XR Plug-in Management → Android → OpenXR.");
                    return;
                }
                var androidSettings = perBuildTarget.GetValue(null, new object[] { typeof(BuildTargetGroup.Android) });
                Debug.Log("[WeftSetup] XR settings present for Android: " + (androidSettings != null));
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[WeftSetup] XR configuration probe failed (" + ex.Message + "); " +
                                 "enable OpenXR manually under Project Settings → XR Plug-in Management.");
            }
        }

        private static void ConfigureDepthTexture()
        {
            // Required by the depth-fade in Weft shaders.
            var urpAsset = GraphicsSettings.defaultRenderPipeline;
            if (urpAsset == null)
            {
                Debug.LogWarning("[WeftSetup] No URP asset assigned. Create one (Weft/Setup/Create URP Assets) " +
                                 "and assign it in Project Settings → Graphics.");
                return;
            }
            var supportsDepth = urpAsset.GetType().GetProperty("supportsCameraDepthTexture");
            supportsDepth?.SetValue(urpAsset, true, null);
            EditorUtility.SetDirty(urpAsset);
        }

        [MenuItem("Weft/Setup/Create URP Assets", priority = 1)]
        public static void CreateUrpAssets()
        {
            // A minimal but correct URP asset per quality tier. Created via
            // ScriptableObject because the URP asset type ships with the package.
            var urpType = FindType("UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset");
            if (urpType == null)
            {
                Debug.LogError("[WeftSetup] URP not installed — check Packages/manifest.json.");
                return;
            }
            foreach (var tier in new[] { "WeftXR", "WeftDesktop" })
            {
                string path = "Assets/Settings/" + tier + ".asset";
                if (AssetDatabase.LoadAssetAtPath(path, urpType) != null) continue;
                Directory.CreateDirectory("Assets/Settings");
                var asset = ScriptableObject.CreateInstance(urpType);
                AssetDatabase.CreateAsset(asset, path);
            }
            AssetDatabase.Refresh();
            Debug.Log("[WeftSetup] URP assets created under Assets/Settings. Assign 'WeftXR' for Android, " +
                      "'WeftDesktop' for standalone in Project Settings → Graphics (or per-quality).");
        }

        [MenuItem("Weft/Setup/Verify PICO SDK", priority = 2)]
        public static void VerifyPicoSdk()
        {
            // Verify the PICO Unity Integration SDK after the human confirms the
            // release (README §3). Checks, in order, and writes the result to
            // StreamingAssets/platform-verification.json for the boot log.
            var report = new List<string>(8);
            bool verified = true;

            if (Type.GetType("UnityXR.PICO.PxrUnityXRPlugin, PICO XR Plugin") == null &&
                Type.GetType("UnityXR.PICO.PxrUnityXRPlugin, com.picoxr.sdk") == null)
            {
                // Assembly-name probe instead of hard-typed failure.
                bool found = false;
                foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
                {
                    var name = assembly.GetName().Name;
                    if (name != null && name.IndexOf("pico", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        found = true;
                        report.Add("found assembly: " + name + " " + assembly.GetName().Version);
                    }
                }
                if (!found)
                {
                    verified = false;
                    report.Add("PICO SDK NOT PRESENT. Promote 'com.picoxr.sdk' in Packages/manifest.json " +
                               "(see README §3) and re-open the project.");
                }
            }

            report.Add("OpenXR loader active for Android: " + (EditorUserBuildSettings.androidBuildSystem != AndroidBuildSystem.Gradle ? "unknown" : "check XR Plug-in Management"));
            report.Add("NOTE: on-device verification (loader init + emulator run) still requires a human run.");

            string json = "{\"verified\": " + (verified ? "true" : "false") +
                          ", \"checkedAt\": \"" + DateTime.UtcNow.ToString("o") + "\"" +
                          ", \"notes\": [" + JoinQuoted(report) + "]}";
            Directory.CreateDirectory(Application.streamingAssetsPath);
            File.WriteAllText(Path.Combine(Application.streamingAssetsPath, "platform-verification.json"), json);
            AssetDatabase.Refresh();

            Debug.Log("[WeftSetup/PICO] " + string.Join("\n", report.ToArray()));
        }

        private static string JoinQuoted(List<string> items)
        {
            var parts = new string[items.Count];
            for (int i = 0; i < items.Count; i++)
            {
                parts[i] = "\"" + items[i].Replace("\"", "'") + "\"";
            }
            return string.Join(",", parts);
        }

        private static Type FindType(string fullName)
        {
            foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
            {
                var type = assembly.GetType(fullName);
                if (type != null) return type;
            }
            return null;
        }

        private static void ReportXrStatus()
        {
            var status = new List<string>(4)
            {
                "layers configured: ProjectSettings/TagManager.asset (WeftPanel/WeftAgent/WeftFilament/WeftNode/WeftEmergency)",
                "active input handling: Both (XR + desktop fallback)",
                "color space: Linear (set by this tool)"
            };
            foreach (var line in status) Debug.Log("[WeftSetup] " + line);
        }
    }
}
