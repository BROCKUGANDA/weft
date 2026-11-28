using System;
using System.Collections;
using UnityEngine;
using Weft.Core;

namespace Weft.Spatial
{
    public enum WeftEnvironmentId { Boot, Loom, Foundry, Theatre, Replay, Arena, Guard }

    /// <summary>
    /// Loads environments additively. Only the Boot scene persists; each
    /// environment owns its lifetime so one environment failing to load never
    /// breaks another (repo rule 9).
    /// </summary>
    public sealed class EnvironmentRouter
    {
        public event Action<WeftEnvironmentId> EnvironmentLoaded;
        public event Action<WeftEnvironmentId, string> EnvironmentFailed;

        public WeftEnvironmentId Current { get; private set; } = WeftEnvironmentId.Boot;
        public bool LastLoadFailed { get; private set; }
        public string LastFailureReason { get; private set; } = string.Empty;

        public IEnumerator LoadEnvironment(WeftEnvironmentId id)
        {
            LastLoadFailed = false;
            LastFailureReason = string.Empty;

            string sceneName;
            switch (id)
            {
                case WeftEnvironmentId.Loom: sceneName = "Loom"; break;
                case WeftEnvironmentId.Foundry: sceneName = "Foundry"; break;
                case WeftEnvironmentId.Theatre: sceneName = "Theatre"; break;
                case WeftEnvironmentId.Replay: sceneName = "Replay"; break;
                case WeftEnvironmentId.Arena: sceneName = "Arena"; break;
                case WeftEnvironmentId.Guard: sceneName = "Guard"; break;
                default: sceneName = "Boot"; break;
            }

            if (UnityEngine.SceneManagement.SceneManager.GetSceneByName(sceneName).isLoaded)
            {
                Current = id;
                var loaded = EnvironmentLoaded;
                if (loaded != null) loaded(id);
                yield break;
            }

            var operation = UnityEngine.SceneManagement.SceneManager.LoadSceneAsync(
                sceneName, UnityEngine.SceneManagement.LoadSceneMode.Additive);
            if (operation == null)
            {
                // Scene not yet generated (SceneBuilder not run) — a real,
                // reportable failure, not a silent skip.
                LastLoadFailed = true;
                LastFailureReason = "Scene '" + sceneName + "' missing. Run Weft → Build → Generate All Scenes.";
                var failed = EnvironmentFailed;
                if (failed != null) failed(id, LastFailureReason);
                yield break;
            }

            while (!operation.isDone) yield return null;

            Current = id;
            var handler = EnvironmentLoaded;
            if (handler != null) handler(id);
        }
    }
}
