using UnityEngine;
using Weft.Data;
using Weft.Spatial.Interaction;

namespace Weft.Spatial.Guard
{
    /// <summary>
    /// An approval gate object in the Guard environment: shows the pending
    /// approval queue binding for a node; approval decisions always go through
    /// the ConfirmationSurface (binds to the operation fingerprint).
    /// </summary>
    public sealed class ApprovalGateObject : MonoBehaviour
    {
        private ApprovalRequestDto _request;
        private Renderer _renderer;

        public string ApprovalId => _request != null ? _request.id : null;

        public static ApprovalGateObject Create(Transform parent, ApprovalRequestDto request, Vector3 position)
        {
            var host = GameObject.CreatePrimitive(PrimitiveType.Cube);
            host.name = "approval:" + (request != null ? request.id : "unknown");
            host.transform.SetParent(parent, false);
            host.transform.localPosition = position;
            host.transform.localScale = new Vector3(0.24f, 0.24f, 0.24f);
            var gate = host.AddComponent<ApprovalGateObject>();
            gate.Bind(request);
            return gate;
        }

        public void Bind(ApprovalRequestDto request)
        {
            _request = request;
            if (_renderer == null) _renderer = GetComponent<Renderer>();
            var selectable = GetComponent<PinchSelectable>() ?? gameObject.AddComponent<PinchSelectable>();
            selectable.Caption = Describe();
        }

        public string Describe()
        {
            if (_request == null) return "No binding";
            return "approval " + _request.id + " · role " + _request.requiredRole +
                   " · " + _request.receivedApprovals + "/" + _request.requiredApprovals;
        }

        /// <summary>Approval decision (reviewer role) via POST /approvals/{id}/decision.</summary>
        public void Decide(bool approve)
        {
            if (_request == null) return;
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) return;
            _ = SendDecision(api, approve);
        }

        private async System.Threading.Tasks.Task SendDecision(ApiClient api, bool approve)
        {
            var body = JsonNode.Object();
            body.Set("decision", JsonNode.FromString(approve ? "approve" : "reject"));
            var result = await api.PostAsync("/approvals/" + _request.id + "/decision", body);
            if (result.Ok)
            {
                Weft.UI.Toast.Show("Approval recorded", ToastKind.Success);
            }
            else
            {
                Weft.UI.Toast.Show("Decision failed: " + (result.Error != null ? result.Error.Message : "transport"), ToastKind.Error);
            }
        }
    }
}
