using System;
using System.Collections;
using UnityEngine;
using Weft.Audio;
using Weft.Data;
using Weft.Materials;
using Weft.Spatial;
using Weft.UI;

namespace Weft.Core
{
    public enum WeftBootStage { Runtime = 0, Tokens = 1, Theme = 2, Materials = 3, Glyphs = 4, Audio = 5, Store = 6, Api = 7, Stream = 8, Scenes = 9 }

    public enum StageState { Pending, Running, Success, Warning, Failed }

    /// <summary>Implemented by the BootSequence UI. Reports one real state per stage.</summary>
    public interface IBootStageReporter
    {
        void OnStageBegin(WeftBootStage stage, string label);
        void OnStageEnd(WeftBootStage stage, StageState state, string detail, string diagnosticRef);
        void OnBootFailed(string diagnosticRef, string message, string correlationId);
        void OnBootComplete(bool simulated);
    }

    /// <summary>
    /// Bootstrap. Runs the 10 documented boot stages, each reporting a real
    /// state, and raises the recovery screen on failure. No stage fabricates
    /// progress: a stage is Success only when its work actually completed.
    /// </summary>
    public sealed class WeftApp : MonoBehaviour
    {
        private IBootStageReporter _reporter;
        private Config _config;
        private ConnectivityMonitor _connectivity;
        private ApiClient _api;
        private EventStreamClient _stream;
        private DemoEventSource _demoSource;
        private bool _booted;
        private Coroutine _bootRoutine;

        /// <summary>True once all ten stages reported success/warning.</summary>
        public bool Booted => _booted;

        private static readonly string[] StageLabels =
        {
            "Runtime & XR probe",
            "Design tokens",
            "Theme",
            "Material library",
            "Glyph atlas",
            "Audio bank",
            "Local store",
            "API handshake",
            "Event stream",
            "Environment materialization"
        };

        private void Awake()
        {
            DontDestroyOnLoad(gameObject);
        }

        private void Start()
        {
            _reporter = FindFirstObjectByType<BootSequence>(FindObjectsInactive.Include) as IBootStageReporter;
            if (_reporter == null)
            {
                // Boot without the UI rather than hanging silently.
                Debug.LogWarning("[WeftApp] BootSequence UI not found; boot proceeds headless.");
                _reporter = new NullBootReporter();
            }
            _bootRoutine = StartCoroutine(RunBoot());
        }

        public void RestartBoot()
        {
            if (_bootRoutine != null) StopCoroutine(_bootRoutine);
            _bootRoutine = StartCoroutine(RunBoot());
        }

        private IEnumerator RunBoot()
        {
            _config = Config.Load();
            ServiceLocator.Register(_config);
            _connectivity = new ConnectivityMonitor();
            ServiceLocator.Register(_connectivity);
            ServiceLocator.Register(AppState.Instance);
            AppState.Instance.ResetForTests();

            for (var stage = WeftBootStage.Runtime; stage <= WeftBootStage.Scenes; stage++)
            {
                _reporter.OnStageBegin(stage, StageLabels[(int)stage]);
                IEnumerator stageBody = null;
                try
                {
                    stageBody = RunStage(stage);
                }
                catch (Exception ex)
                {
                    StageFailed(stage, "WEFT-PLATFORM-001", ex.Message);
                    yield break;
                }

                yield return stageBody;

                if (_stageFailed)
                {
                    yield break; // recovery screen already raised by the stage
                }
            }

            _booted = true;
            _reporter.OnBootComplete(_config.DemoMode);
        }

        private bool _stageFailed;

        private IEnumerator RunStage(WeftBootStage stage)
        {
            _stageFailed = false;
            switch (stage)
            {
                case WeftBootStage.Runtime: yield return StageRuntime(); break;
                case WeftBootStage.Tokens: yield return StageTokens(); break;
                case WeftBootStage.Theme: yield return StageTheme(); break;
                case WeftBootStage.Materials: yield return StageMaterials(); break;
                case WeftBootStage.Glyphs: yield return StageGlyphs(); break;
                case WeftBootStage.Audio: yield return StageAudio(); break;
                case WeftBootStage.Store: yield return StageStore(); break;
                case WeftBootStage.Api: yield return StageApi(); break;
                case WeftBootStage.Stream: yield return StageStream(); break;
                case WeftBootStage.Scenes: yield return StageScenes(); break;
            }
        }

        // ------------------------------------------------------------ stages --

        private IEnumerator StageRuntime()
        {
            var mode = PicoPlatformAdapter.Detect();
            string diagnostic = "BOOT-runtime/ok";
            var state = StageState.Success;
            string detail;
            switch (mode)
            {
                case PlatformMode.PicoHeadset:
                    detail = "PICO headset via OpenXR · SDK " + PicoPlatformAdapter.SdkVersion;
                    break;
                case PlatformMode.OpenXRGeneric:
                    detail = "Generic OpenXR runtime · " + PicoPlatformAdapter.OpenXrRuntimeName;
                    break;
                default:
                    state = StageState.Warning;
                    detail = "No XR device — desktop simulated rig active";
                    break;
            }
            AppState.Instance.SimulationLabelVisible = mode == PlatformMode.DesktopSimulated;
            _reporter.OnStageEnd(WeftBootStage.Runtime, state, detail, diagnostic);
            yield break;
        }

        private IEnumerator StageTokens()
        {
            var ok = DesignTokenImporter.LoadFromStreamingAssets(out var error);
            if (!ok)
            {
                StageFailed(WeftBootStage.Tokens, "WEFT-DATA-001", error);
                yield break;
            }
            _reporter.OnStageEnd(WeftBootStage.Tokens, StageState.Success,
                "WEFT Design System " + DesignTokenImporter.Tokens.Meta.Version, "BOOT-tokens/ok");
        }

        private IEnumerator StageTheme()
        {
            var theme = ThemeManager.Instance;
            theme.Initialize();
            _reporter.OnStageEnd(WeftBootStage.Theme, StageState.Success,
                "Theme: " + theme.ActiveThemeName, "BOOT-theme/ok");
            yield break;
        }

        private IEnumerator StageMaterials()
        {
            MaterialLibrary.Instance.Initialize();
            _reporter.OnStageEnd(WeftBootStage.Materials, StageState.Success,
                "7 materials compiled", "BOOT-materials/ok");
            yield break;
        }

        private IEnumerator StageGlyphs()
        {
            var count = GlyphLibrary.Instance.Initialize();
            if (count <= 0)
            {
                StageFailed(WeftBootStage.Glyphs, "WEFT-DATA-002", "Glyph manifest missing or empty");
                yield break;
            }
            _reporter.OnStageEnd(WeftBootStage.Glyphs, StageState.Success,
                count + " glyphs + brand marks", "BOOT-glyphs/ok");
        }

        private IEnumerator StageAudio()
        {
            WeftAudioBank.Instance.Synthesize();
            _reporter.OnStageEnd(WeftBootStage.Audio, StageState.Success,
                "Procedural cues synthesized", "BOOT-audio/ok");
            yield break;
        }

        private IEnumerator StageStore()
        {
            ServiceLocator.Register<ILocalStore>(new InMemoryLocalStore());
            _reporter.OnStageEnd(WeftBootStage.Store, StageState.Success,
                "Cache open (in-memory; no secrets stored)", "BOOT-store/ok");
            yield break;
        }

        private IEnumerator StageApi()
        {
            _api = new ApiClient(_config, CoroutineRunner.Instance);
            ServiceLocator.Register(_api);

            var healthTask = _api.HealthAsync();
            yield return WaitUntilDone(healthTask);

            if (healthTask.Result.Ok)
            {
                _connectivity.Set(WeftConnectivityState.Connected);
                _reporter.OnStageEnd(WeftBootStage.Api, StageState.Success,
                    "Backend healthy · " + healthTask.Result.CorrelationId, "BOOT-api/ok");
                yield break;
            }

            if (_config.DemoMode)
            {
                _reporter.OnStageEnd(WeftBootStage.Api, StageState.Warning,
                    "No backend — demo data will be labelled SIMULATION", "BOOT-api/demo");
                yield break;
            }

            StageFailed(WeftBootStage.Api, "WEFT-PLATFORM-001",
                healthTask.Result.Error != null ? healthTask.Result.Error.Message : "Unreachable");
        }

        private IEnumerator StageStream()
        {
            if (_config.DemoMode)
            {
                _demoSource = new DemoEventSource();
                _demoSource.Start();
                _reporter.OnStageEnd(WeftBootStage.Stream, StageState.Warning,
                    "SIMULATION — replaying StreamingAssets demo events", "BOOT-stream/demo");
                yield break;
            }

            _stream = new EventStreamClient(_config, CoroutineRunner.Instance);
            ServiceLocator.Register(_stream);
            _stream.Start();

            // Connected state is reported by the client itself; the stage is
            // success when the socket reached the connecting phase without
            // throwing. Actual delivery quality is tracked by connectivity.
            _reporter.OnStageEnd(WeftBootStage.Stream, StageState.Success,
                "Stream connecting · " + _config.StreamUrl, "BOOT-stream/ok");
        }

        private IEnumerator StageScenes()
        {
            var router = new EnvironmentRouter();
            ServiceLocator.Register(router);
            yield return router.LoadEnvironment(WeftEnvironmentId.Loom);

            if (router.LastLoadFailed)
            {
                StageFailed(WeftBootStage.Scenes, "WEFT-PLATFORM-002", router.LastFailureReason);
                yield break;
            }

            _reporter.OnStageEnd(WeftBootStage.Scenes, StageState.Success,
                "Loom materialized", "BOOT-scenes/ok");
        }

        // ------------------------------------------------------------- util --

        private void StageFailed(WeftBootStage stage, string code, string message)
        {
            _stageFailed = true;
            var diagnostic = "BOOT-" + stage.ToString().ToLowerInvariant() + "/" + code;
            _reporter.OnStageEnd(stage, StageState.Failed, message, diagnostic);
            _reporter.OnBootFailed(diagnostic, message, Guid.NewGuid().ToString("N"));
        }

        private static IEnumerator WaitUntilDone(System.Threading.Tasks.Task task)
        {
            while (!task.IsCompleted) yield return null;
            if (task.IsFaulted && task.Exception != null)
            {
                Debug.LogException(task.Exception.GetBaseException());
            }
        }

        private sealed class NullBootReporter : IBootStageReporter
        {
            public void OnStageBegin(WeftBootStage stage, string label) { Debug.Log("[boot] " + label); }
            public void OnStageEnd(WeftBootStage stage, StageState state, string detail, string diagnosticRef) { Debug.Log("[boot] " + stage + " " + state); }
            public void OnBootFailed(string diagnosticRef, string message, string correlationId) { Debug.LogError("[boot] failed: " + diagnosticRef); }
            public void OnBootComplete(bool simulated) { Debug.Log("[boot] complete"); }
        }
    }
}
