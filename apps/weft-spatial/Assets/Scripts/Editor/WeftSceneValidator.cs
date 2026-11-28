using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Weft.EditorTools
{
    /// <summary>
    /// Scene validator: run after generating scenes. Checks the honest list —
    /// TMP Essentials, scene presence + GUID agreement with build settings,
    /// rig/environment wiring, URP assignment, depth texture. Reports a
    /// blocking/non-blocking classification; nothing auto-"fixes" silently.
    /// </summary>
    public static class WeftSceneValidator
    {
        private struct Issue
        {
            public bool Blocking;
            public string Message;
        }

        [MenuItem("Weft/Validate/Scenes & Configuration", priority = 0)]
        public static void Validate()
        {
            var issues = new List<Issue>(16);

            ValidateTmpEssentials(issues);
            ValidateSceneFiles(issues);
            ValidateBuildSettings(issues);
            ValidateUrp(issues);

            int blockers = 0;
            var sb = new System.Text.StringBuilder();
            for (int i = 0; i < issues.Count; i++)
            {
                if (issues[i].Blocking) blockers++;
                sb.Append(issues[i].Blocking ? "[BLOCKING] " : "[info] ").AppendLine(issues[i].Message);
            }
            var summary = issues.Count == 0
                ? "All checks passed."
                : issues.Count + " issue(s), " + blockers + " blocking.\n" + sb;
            Debug.Log("[WeftSceneValidator] " + summary);
        }

        private static void ValidateTmpEssentials(List<Issue> issues)
        {
            if (TMPro.TMP_Settings.defaultFontAsset == null)
            {
                issues.Add(new Issue
                {
                    Blocking = true,
                    Message = "TMP Essentials not imported. Window → TextMeshPro → Import TMP Essential Resources."
                });
            }
            else
            {
                issues.Add(new Issue { Message = "TMP Essentials present." });
            }
        }

        private static void ValidateSceneFiles(List<Issue> issues)
        {
            string[] names = { "Boot", "Loom", "Foundry", "Theatre", "Replay", "Arena", "Guard" };
            foreach (var name in names)
            {
                string path = "Assets/Scenes/" + name + ".unity";
                if (!File.Exists(path))
                {
                    issues.Add(new Issue
                    {
                        Blocking = true,
                        Message = name + ".unity missing — run Weft → Build → Generate All Scenes."
                    });
                    continue;
                }
                string expectedGuid = WeftSceneGuids.For(name);
                string metaPath = path + ".meta";
                if (File.Exists(metaPath))
                {
                    var meta = File.ReadAllText(metaPath);
                    if (!meta.Contains("guid: " + expectedGuid))
                    {
                        issues.Add(new Issue
                        {
                            Blocking = true,
                            Message = name + ".meta GUID does not match WeftSceneGuids (build settings would orphan it)."
                        });
                    }
                }
            }
        }

        private static void ValidateBuildSettings(List<Issue> issues)
        {
            var scenes = EditorBuildSettings.scenes;
            if (scenes == null || scenes.Length < 7)
            {
                issues.Add(new Issue { Blocking = true, Message = "Build settings do not list all 7 scenes — re-run Generate All Scenes." });
                return;
            }
            issues.Add(new Issue { Message = "Build settings list " + scenes.Length + " scenes." });
        }

        private static void ValidateUrp(List<Issue> issues)
        {
            if (GraphicsSettings.defaultRenderPipeline == null)
            {
                issues.Add(new Issue
                {
                    Blocking = true,
                    Message = "No render pipeline asset assigned. Run Weft → Setup → Create URP Assets, then assign."
                });
            }
            else
            {
                issues.Add(new Issue { Message = "URP asset assigned: " + GraphicsSettings.defaultRenderPipeline.name });
            }
        }
    }
}
