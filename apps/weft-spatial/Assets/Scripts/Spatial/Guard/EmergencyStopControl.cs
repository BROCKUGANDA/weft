using System;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.Materials;
using Weft.Spatial.Interaction;
using Weft.UI;

namespace Weft.Spatial.Guard
{
    /// <summary>
    /// The emergency stop: visually and spatially DISTINCT from ordinary
    /// controls — isolated position, WarningFracture material, larger hit area,
    /// hatched glyph — and it can only fire through the ConfirmationSurface
    /// that names the exact policy target and consequences. Calls
    /// POST /policies/emergency-stop; release mirrors it.
    /// </summary>
    public sealed class EmergencyStopControl : MonoBehaviour
    {
        private Renderer _renderer;
        private WeftPanel _confirmPanel;
        public bool Engaged { get; private set; }

        public static EmergencyStopControl Create(Transform parent, Vector3 position)
        {
            // Isolated: its own object, away from other controls.
            var host = GameObject.CreatePrimitive(PrimitiveType.Cube);
            host.name = "EmergencyStop";
            host.transform.SetParent(parent, false);
            host.transform.localPosition = position;
            host.transform.localScale = new Vector3(0.4f, 0.4f, 0.4f); // larger than ordinary controls
            UiFactory.SetLayerSafe(host, "WeftEmergency");
            var control = host.AddComponent<EmergencyStopControl>();
            host.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.WarningFracture);

            var tooltip = host.AddComponent<SpatialTooltip>();
            tooltip.TooltipTitle = "Emergency stop";
            tooltip.TooltipBody = "Halts all agent activity for the organization. Requires owner role and explicit confirmation.";
            return control;
        }

        private void Update()
        {
            // Desktop fallback: G raises the emergency-stop confirmation
            // surface (never engages directly).
            if (Input.GetKeyDown(KeyCode.G)) Engage();
        }

        private void Awake()
        {
            _renderer = GetComponent<Renderer>();
        }

        /// <summary>Raises the deliberate confirmation surface — never a direct action.</summary>
        public void Engage()
        {
            if (Engaged)
            {
                Toast.Show("Emergency stop is already engaged. Use Release to resume activity.", ToastKind.Warning);
                return;
            }

            if (!ServiceLocator.TryGet<Config>(out var config))
            {
                Toast.Show("No configuration — cannot determine target organization.", ToastKind.Error);
                return;
            }

            var target = string.IsNullOrEmpty(config.OrganizationId) ? "current organization" : "organization " + config.OrganizationId;

            ConfirmationSurface.Request(
                "ENGAGE EMERGENCY STOP",
                "Target: " + target + " (POST /api/v1/policies/emergency-stop).\n" +
                "Consequences: every agent run in the organization is halted at the next safe point; queued runs are cancelled; " +
                "human approval queues are frozen. The stop is recorded in the audit trail and requires an owner to release. " +
                "No data is deleted.",
                EngageConfirmed,
                () => Toast.Show("Emergency stop not engaged", ToastKind.Info));
        }

        private void EngageConfirmed()
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api))
            {
                Toast.Show("No API connection — stop NOT engaged. Use the PICO power/manual procedure.", ToastKind.Error);
                return;
            }
            _ = SendEngage(api);
        }

        private async System.Threading.Tasks.Task SendEngage(ApiClient api)
        {
            var result = await api.PostAsync("/policies/emergency-stop", JsonNode.Object());
            if (result.Ok)
            {
                Engaged = true;
                UpdateVisual();
                new Weft.Audio.SpatialAudio(Spatial.Layout.ComfortSettings.Instance).Play(Weft.Audio.WeftCue.EmergencyStop);
                Toast.Show("Emergency stop engaged on the organization policy", ToastKind.Error);
            }
            else
            {
                // Honest failure: the stop did NOT happen.
                Toast.Show("Emergency stop FAILED: " + (result.Error != null ? result.Error.Message : "transport") +
                    ". This client did not halt anything.", ToastKind.Error);
            }
        }

        public async System.Threading.Tasks.Task ReleaseAsync()
        {
            if (!Engaged)
            {
                Toast.Show("No emergency stop is engaged.", ToastKind.Info);
                return;
            }
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) return;

            var result = await api.PostAsync("/policies/emergency-stop/release", JsonNode.Object());
            if (result.Ok)
            {
                Engaged = false;
                UpdateVisual();
                Toast.Show("Emergency stop released", ToastKind.Success);
            }
            else
            {
                Toast.Show("Release failed: " + (result.Error != null ? result.Error.Message : "transport"), ToastKind.Error);
            }
        }

        private void UpdateVisual()
        {
            if (_renderer == null) return;
            var block = new MaterialPropertyBlock();
            _renderer.GetPropertyBlock(block);
            block.SetFloat(Shader.PropertyToID("_FractureAmount"), Engaged ? 1f : 0.2f);
            _renderer.SetPropertyBlock(block);
        }
    }
}
