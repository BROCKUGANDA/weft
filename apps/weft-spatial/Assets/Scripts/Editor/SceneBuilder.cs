using System;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Weft.Core;
using Weft.Spatial.Arena;
using Weft.Spatial.Foundry;
using Weft.Spatial.Guard;
using Weft.Spatial.Loom;
using Weft.Spatial.Replay;
using Weft.Spatial.Theatre;
using Weft.UI;

namespace Weft.EditorTools
{
    /// <summary>
    /// Generates the seven scenes programmatically. Hand-authoring .unity YAML
    /// is impractical and error-prone; building scenes in the editor IS the
    /// honest, reproducible way to ship generated scenes. Every scene gets the
    /// WEFT rig: CameraRig, environment component, event-lit geometry, and the
    /// WeftApp/bootstrap only in Boot.
    /// </summary>
    public static class SceneBuilder
    {
        [MenuItem("Weft/Build/Generate All Scenes", priority = 0)]
        public static void GenerateAll()
        {
            EnsureFolder("Assets/Scenes");
            Generate("Boot", BuildBoot);
            Generate("Loom", BuildLoom);
            Generate("Foundry", BuildFoundry);
            Generate("Theatre", BuildTheatre);
            Generate("Replay", BuildReplay);
            Generate("Arena", BuildArena);
            Generate("Guard", BuildGuard);

            RegisterBuildScenes();
            AssetDatabase.Refresh();
            Debug.Log("[SceneBuilder] 7 scenes generated and registered.");
        }

        [MenuItem("Weft/Build/Generate Scene/Boot", priority = 10)]
        public static void GenerateBoot() { EnsureFolder("Assets/Scenes"); Generate("Boot", BuildBoot); AssetDatabase.Refresh(); }

        private static void EnsureFolder(string path)
        {
            if (!AssetDatabase.IsValidFolder(path))
            {
                var parent = Path.GetDirectoryName(path)?.Replace('\\', '/');
                var leaf = Path.GetFileName(path);
                if (!string.IsNullOrEmpty(parent) && !AssetDatabase.IsValidFolder(parent))
                {
                    EnsureFolder(parent);
                }
                AssetDatabase.CreateFolder(parent, leaf);
            }
        }

        private static void Generate(string sceneName, Action<UnityEngine.SceneManagement.Scene> build)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            build(scene);

            string path = "Assets/Scenes/" + sceneName + ".unity";
            EditorSceneManager.SaveScene(scene, path);
            WriteMeta(path, WeftSceneGuids.For(sceneName));
        }

        /// <summary>Writes a stable .meta with our fixed GUID so build settings resolve.</summary>
        private static void WriteMeta(string scenePath, string guid)
        {
            if (string.IsNullOrEmpty(guid)) return;
            string metaPath = scenePath + ".meta";
            var sb = new StringBuilder();
            sb.AppendLine("fileFormatVersion: 2");
            sb.AppendLine("guid: " + guid);
            sb.AppendLine("DefaultImporter:");
            sb.AppendLine("  externalObjects: {}");
            sb.AppendLine("  userData:");
            sb.AppendLine("  assetBundleName:");
            sb.AppendLine("  assetBundleVariant:");
            File.WriteAllText(metaPath, sb.ToString());
        }

        private static void RegisterBuildScenes()
        {
            var scenes = new System.Collections.Generic.List<EditorBuildSettingsScene>(7);
            string[] names = { "Boot", "Loom", "Foundry", "Theatre", "Replay", "Arena", "Guard" };
            foreach (var name in names)
            {
                scenes.Add(new EditorBuildSettingsScene("Assets/Scenes/" + name + ".unity", true));
            }
            EditorBuildSettings.scenes = scenes.ToArray();
        }

        // -------------------------------------------------------- scene bodies --

        private static void BuildBoot(UnityEngine.SceneManagement.Scene scene)
        {
            var app = new GameObject("[WeftApp]");
            app.AddComponent<WeftApp>();

            var boot = new GameObject("BootSequence");
            boot.AddComponent<BootSequence>();

            var cameraRig = new GameObject("CameraRig");
            var rig = cameraRig.AddComponent<CameraRig>();
            var cameraGo = new GameObject("HeadCamera", typeof(Camera), typeof(AudioListener));
            cameraGo.transform.SetParent(cameraRig.transform, false);
            cameraGo.transform.localPosition = new Vector3(0f, 1.6f, 0f);
            var camera = cameraGo.GetComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(0.027f, 0.035f, 0.051f, 1f); // ink-1000
            camera.nearClipPlane = 0.02f;
            camera.farClipPlane = 60f;
            camera.stereoTargetEye = StereoTargetEyeMask.Both;

            // A quiet environment: soft ground plane + key light.
            var light = new GameObject("KeyLight", typeof(Light));
            light.transform.position = new Vector3(3f, 6f, -2f);
            light.transform.LookAt(Vector3.zero);
            var lightSource = light.GetComponent<Light>();
            lightSource.type = LightType.Directional;
            lightSource.intensity = 1.1f;
            lightSource.shadows = LightShadows.Soft;

            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.localScale = new Vector3(3f, 1f, 3f);
            ground.GetComponent<Renderer>().sharedMaterial = new Material(Shader.Find("Weft/ObsidianGlass"));
        }

        private static void BuildLoom(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "LoomEnvironment", typeof(LoomEnvironment));
        }

        private static void BuildFoundry(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "FoundryEnvironment", typeof(FoundryEnvironment));
        }

        private static void BuildTheatre(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "TheatreEnvironment", typeof(TheatreEnvironment));
        }

        private static void BuildReplay(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "ReplayChamber", typeof(ReplayChamber));
        }

        private static void BuildArena(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "ArenaEnvironment", typeof(ArenaEnvironment));
        }

        private static void BuildGuard(UnityEngine.SceneManagement.Scene scene)
        {
            BuildEnvironmentShell(scene, "GuardEnvironment", typeof(GuardEnvironment));
        }

        /// <summary>Shared environment shell: rig + light + environment component.</summary>
        private static void BuildEnvironmentShell(UnityEngine.SceneManagement.Scene scene, string envName, Type environmentType)
        {
            var cameraRig = new GameObject("CameraRig");
            cameraRig.AddComponent<CameraRig>();
            var cameraGo = new GameObject("HeadCamera", typeof(Camera), typeof(AudioListener));
            cameraGo.transform.SetParent(cameraRig.transform, false);
            cameraGo.transform.localPosition = new Vector3(0f, 1.6f, 2.4f);
            var camera = cameraGo.GetComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(0.027f, 0.035f, 0.051f, 1f);
            camera.nearClipPlane = 0.02f;
            camera.farClipPlane = 80f;
            camera.stereoTargetEye = StereoTargetEyeMask.Both;

            var light = new GameObject("KeyLight", typeof(Light));
            light.transform.position = new Vector3(2f, 5f, 2f);
            light.transform.LookAt(Vector3.zero);
            var lightSource = light.GetComponent<Light>();
            lightSource.type = LightType.Directional;
            lightSource.intensity = 1.0f;
            lightSource.shadows = LightShadows.Soft;

            var environment = new GameObject(envName);
            environment.AddComponent(environmentType);
        }
    }
}
