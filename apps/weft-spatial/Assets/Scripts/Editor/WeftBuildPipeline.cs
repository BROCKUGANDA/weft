using System;
using System.Diagnostics;
using System.IO;
using UnityEditor;
using UnityEngine;
using Debug = UnityEngine.Debug;

namespace Weft.EditorTools
{
    /// <summary>
    /// Build pipeline for PICO. Builds an Android APK via Unity's normal build
    /// pipeline, then installs to the PICO Developer Emulator over adb. The
    /// optional PICO CLI path is wired but marked RELEASE-TO-CONFIRM — every
    /// invocation is logged so the first verified run can be audited.
    /// </summary>
    public static class WeftBuildPipeline
    {
        private const string ApkName = "Weft-Spatial.apk";
        private const string BuildLogRelative = "Library/Logs/Weft/build.log";

        [MenuItem("Weft/Build/Build APK (Android/PICO)", priority = 0)]
        public static void BuildApk()
        {
            Directory.CreateDirectory("Builds/Pico");
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = EditorBuildSettings.scenes != null ? Paths() : new[] { "Assets/Scenes/Boot.unity" },
                locationPathName = "Builds/Pico/" + ApkName,
                target = BuildTarget.Android,
                options = BuildOptions.None
            });

            if (report.summary.result == BuildResult.Succeeded)
            {
                Log("APK built: " + report.summary.outputPath + " (" + report.summary.totalSize + " bytes)");
            }
            else
            {
                Log("Build FAILED: " + report.summary.result + " — see the console for details.");
            }
        }

        [MenuItem("Weft/Build/Install to PICO Emulator", priority = 1)]
        public static void InstallToEmulator()
        {
            string apk = "Builds/Pico/" + ApkName;
            if (!File.Exists(apk))
            {
                Debug.LogError("[WeftBuildPipeline] No APK at " + apk + " — build first (Weft/Build/Build APK).");
                return;
            }

            string adb = FindAdb();
            if (adb == null)
            {
                Debug.LogError("[WeftBuildPipeline] adb not found. Install the PICO Developer Emulator " +
                               "or set WEFT_ADB_PATH. The emulator is an Android device; installs go over adb.");
                return;
            }

            Run(adb, "devices", "list devices");
            Run(adb, "install -r \"" + Path.GetFullPath(apk) + "\"", "install APK");
            Run(adb, "shell am start -n com.weft.spatial/com.unity3d.player.UnityPlayerActivity", "launch app");
        }

        [MenuItem("Weft/Build/PICO CLI (RELEASE-TO-CONFIRM)", priority = 2)]
        public static void PicoCliPath()
        {
            Debug.LogWarning(
                "[WeftBuildPipeline] The PICO CLI command set is RELEASE-TO-CONFIRM: confirm the exact " +
                "invocation against https://developer.picoxr.com/document/unity/emulator and record it in " +
                "PicoCliInvocation below. Nothing in this menu runs an unverified command.");
        }

        /// <summary>
        /// Wire the verified PICO CLI invocation here after confirming the CLI:
        /// e.g. Run(picoCli, "build --platform android", "pico build"). Kept as
        /// an explicit, empty-until-verified hook by design.
        /// </summary>
        public static void PicoCliInvocation()
        {
            // Intentionally unimplemented until verified (see menu item above).
        }

        private static string[] Paths()
        {
            var list = new string[EditorBuildSettings.scenes.Length];
            for (int i = 0; i < list.Length; i++) list[i] = EditorBuildSettings.scenes[i].path;
            return list;
        }

        private static string FindAdb()
        {
            var env = System.Environment.GetEnvironmentVariable("WEFT_ADB_PATH");
            if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;

            // PICO emulator installs its own adb alongside the runtime.
            string[] candidates =
            {
                Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData),
                    "PICO Developer Emulator/adb/adb.exe"),
                "adb" // on PATH
            };
            foreach (var candidate in candidates)
            {
                try
                {
                    using (var probe = Process.Start(new ProcessStartInfo
                    {
                        FileName = candidate,
                        Arguments = "version",
                        RedirectStandardOutput = true,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    }))
                    {
                        if (probe != null && probe.WaitForExit(4000) && probe.ExitCode == 0) return candidate;
                    }
                }
                catch (Exception) { /* try next */ }
            }
            return null;
        }

        private static void Run(string fileName, string arguments, string label)
        {
            Log("> " + fileName + " " + arguments);
            try
            {
                using (var process = Process.Start(new ProcessStartInfo
                {
                    FileName = fileName,
                    Arguments = arguments,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }))
                {
                    if (process == null) return;
                    string output = process.StandardOutput.ReadToEnd() + process.StandardError.ReadToEnd();
                    process.WaitForExit(120000);
                    Log(label + " → exit " + process.ExitCode + (output.Length > 0 ? "\n" + output : string.Empty));
                }
            }
            catch (Exception ex)
            {
                Log(label + " → exception: " + ex.Message);
            }
        }

        private static void Log(string line)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(BuildLogRelative) ?? "Library/Logs/Weft");
            File.AppendAllText(BuildLogRelative, DateTime.UtcNow.ToString("o") + " " + line + System.Environment.NewLine);
            Debug.Log("[WeftBuildPipeline] " + line);
        }
    }
}
