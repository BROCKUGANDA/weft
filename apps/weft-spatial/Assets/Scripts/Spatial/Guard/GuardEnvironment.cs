using System.Collections;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Guard
{
    /// <summary>
    /// Guard environment: approval queue gates and the isolated emergency stop.
    /// Approvals come from GET /approvals (pending only); the emergency stop is
    /// spatially isolated at the far side of the environment.
    /// </summary>
    public sealed class GuardEnvironment : MonoBehaviour
    {
        private readonly System.Collections.Generic.List<ApprovalGateObject> _gates =
            new System.Collections.Generic.List<ApprovalGateObject>(8);

        private EmergencyStopControl _stop;

        private void Start()
        {
            _stop = EmergencyStopControl.Create(transform, new Vector3(0f, 1.4f, -3.5f));
            StartCoroutine(LoadApprovals());
        }

        private IEnumerator LoadApprovals()
        {
            if (ServiceLocator.TryGet<Config>(out var config) && config.DemoMode)
            {
                // Demo: one pending approval bound to the demo mission graph.
                var demo = new ApprovalRequestDto
                {
                    id = "apr_demo_0001",
                    runId = "run_demo_incident",
                    nodeId = "wfn_approval",
                    status = "pending",
                    requiredRole = "reviewer",
                    requiredApprovals = 1,
                    receivedApprovals = 0
                };
                AddGate(demo);
                yield break;
            }

            if (!ServiceLocator.TryGet<ApiClient>(out var api)) yield break;

            var task = api.GetAsync("/approvals");
            while (!task.IsCompleted) yield return null;

            var result = task.Result;
            if (!result.Ok || result.Body == null)
            {
                EmptyState.ShowIn(null, "Approvals unavailable: " +
                    (result.Error != null ? result.Error.Message : "transport"));
                yield break;
            }

            var entries = result.Body.Get("entries") ?? result.Body;
            if (entries.Kind != JsonKind.Array)
            {
                yield break;
            }

            int placed = 0;
            for (int i = 0; i < entries.Count && placed < 8; i++)
            {
                var request = ApprovalRequestDto.FromJson(entries.Child(i));
                if (request == null || request.status != "pending") continue;
                AddGate(request);
                placed++;
            }

            if (placed == 0)
            {
                EmptyState.ShowIn(null, "No pending approvals. The queue is clear.");
            }
        }

        private void AddGate(ApprovalRequestDto request)
        {
            var gate = ApprovalGateObject.Create(transform, request,
                new Vector3(-2.4f + _gates.Count * 1.2f, 1.5f, 0.5f));
            _gates.Add(gate);
        }
    }
}
