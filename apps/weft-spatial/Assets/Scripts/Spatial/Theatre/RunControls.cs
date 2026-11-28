using System;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Run controls: pause/resume/cancel/retry via POST /runs/{id}/control.
    /// The FROZEN VIEW toggle freezes *visual playback only* and shows the
    /// indicator; backend state keeps advancing and is displayed live.
    /// </summary>
    public sealed class RunControls : WeftPanel
    {
        private string _runId = string.Empty;
        private StatusPill _frozenPill;
        private WeftButton _pauseButton;
        private WeftButton _cancelButton;

        public event Action<EventEnvelopeDto> NothingExternal; // reserved for host wiring

        protected override void Awake()
        {
            base.Awake();
            SetTitle("Run Controls");
        }

        public void BindRun(string runId)
        {
            _runId = runId ?? string.Empty;
        }

        protected override void BuildContent()
        {
            if (ContentRoot == null) return;

            _frozenPill = StatusPill.Create(ContentRoot, "FrozenViewPill", "FROZEN VIEW", "pending");
            _frozenPill.SetVisible(false);

            _pauseButton = WeftButton.Create(ContentRoot, "PauseButton", "Pause playback", OnTogglePlayback);
            _cancelButton = WeftButton.Create(ContentRoot, "CancelButton", "Cancel run", OnCancelRun);

            UiFactory.Label(ContentRoot, "FrozenHelp",
                "FROZEN VIEW pauses this visualization only. The backend keeps running and the live state readout continues.",
                "body-small", new Vector2(0f, -60f), new Vector2(520f, 60f));
        }

        private void OnTogglePlayback()
        {
            var appState = AppState.Instance;
            appState.VisualPlaybackFrozen = !appState.VisualPlaybackFrozen;
            _frozenPill.SetVisible(appState.VisualPlaybackFrozen);
            _pauseButton.SetLabel(appState.VisualPlaybackFrozen ? "Resume playback" : "Pause playback");

            if (!appState.VisualPlaybackFrozen)
            {
                var animator = FindFirstObjectByType<ExecutionAnimator>(FindObjectsInactive.Include);
                if (animator != null) animator.CatchUp();
            }
        }

        private void OnCancelRun()
        {
            if (string.IsNullOrEmpty(_runId))
            {
                Toast.Show("No active run to cancel", ToastKind.Info);
                return;
            }

            var body = JsonNode.Object();
            body.Set("action", JsonNode.FromString("cancel"));
            ConfirmationSurface.Request(
                "Cancel run " + _runId + "?",
                "The workflow engine will stop this run at the next safe point. In-flight agent work is cancelled; completed work stays recorded.",
                () => _ = SendControl(body));
        }

        private async System.Threading.Tasks.Task SendControl(JsonNode body)
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api) || string.IsNullOrEmpty(_runId)) return;
            var result = await api.PostAsync("/runs/" + _runId + "/control", body);
            if (result.Ok)
            {
                Toast.Show("Run control accepted", ToastKind.Success);
            }
            else
            {
                Toast.Show("Control failed: " + (result.Error != null ? result.Error.Message : "transport error"), ToastKind.Error);
            }
        }
    }
}
