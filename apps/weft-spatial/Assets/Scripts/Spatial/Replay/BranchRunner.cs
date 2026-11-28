using System;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.Spatial.Interaction;
using Weft.UI;

namespace Weft.Spatial.Replay
{
    /// <summary>
    /// Branch runner: from a checkpoint, POST /replays/{runId}/branch with the
    /// exact checkpoint reference. Requires a ConfirmationSurface (consequential)
    /// and a reachable API; the button is disabled with an explanation otherwise.
    /// </summary>
    public sealed class BranchRunner : MonoBehaviour
    {
        public bool BackendReachable { get; private set; }

        private void Start()
        {
            BackendReachable = ServiceLocator.TryGet<ConnectivityMonitor>(out var connectivity) && connectivity.IsLive;
        }

        public void RequestBranch(CheckpointDto checkpoint, string runId)
        {
            if (checkpoint == null || string.IsNullOrEmpty(runId))
            {
                Toast.Show("Branching needs a recorded checkpoint — none selected.", ToastKind.Warning);
                return;
            }

            if (!BackendReachable)
            {
                Toast.Show("Branch runs need the backend. Reconnect, or run in simulation mode to explore.", ToastKind.Warning);
                return;
            }

            ConfirmationSurface.Request(
                "Branch run from checkpoint " + checkpoint.id + "?",
                "A new run will replay recorded events up to sequence " +
                checkpoint.sequence.ToString(System.Globalization.CultureInfo.InvariantCulture) +
                " and then continue independently. The original run is untouched. This action is recorded in the audit trail.",
                () => _ = SendBranch(checkpoint, runId));
        }

        private async System.Threading.Tasks.Task SendBranch(CheckpointDto checkpoint, string runId)
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) return;

            var body = JsonNode.Object();
            body.Set("checkpointId", JsonNode.FromString(checkpoint.id));
            body.Set("sequence", JsonNode.FromNumber(checkpoint.sequence));
            if (!string.IsNullOrEmpty(checkpoint.nodeId))
            {
                body.Set("nodeId", JsonNode.FromString(checkpoint.nodeId));
            }

            var result = await api.PostAsync("/replays/" + runId + "/branch", body);
            if (result.Ok)
            {
                Toast.Show("Branch run created: " + (result.Body != null ? result.Body.Str("id", "run") : "run"), ToastKind.Success);
            }
            else
            {
                Toast.Show("Branch failed: " + (result.Error != null ? result.Error.Message : "transport error"), ToastKind.Error);
            }
        }
    }
}
