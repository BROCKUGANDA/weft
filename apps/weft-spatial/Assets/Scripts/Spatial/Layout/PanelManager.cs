using System;
using System.Collections.Generic;
using UnityEngine;
using Weft.Animation;
using Weft.UI;

namespace Weft.Spatial.Layout
{
    /// <summary>
    /// Routes WeftPanels between docked, floating and hidden states and owns
    /// the workspace layout mode (seated / standing). Panel moves are smooth
    /// and cancellable; ColliderService keeps panels from overlapping.
    /// </summary>
    public sealed class PanelManager : MonoBehaviour
    {
        [SerializeField] private string panelId = "panel";

        public string PanelId => panelId;
        public PanelDock CurrentDock { get; internal set; }

        private static readonly List<PanelManager> OpenPanels = new List<PanelManager>(8);
        private Vector3 _floatingOffset = new Vector3(0f, -0.05f, 0f);
        private bool _visible = true;

        public bool IsVisible => _visible;

        public event Action<bool> VisibilityChanged;

        private void OnEnable()
        {
            if (!OpenPanels.Contains(this)) OpenPanels.Add(this);
        }

        private void OnDisable()
        {
            OpenPanels.Remove(this);
        }

        public void Float(Vector3 targetPosition, Quaternion targetRotation)
        {
            if (CurrentDock != null) CurrentDock.Undock(this);
            var from = transform.position;
            var fromRotation = transform.rotation;
            TransitionController.Play(gameObject, t =>
            {
                transform.position = Vector3.LerpUnclamped(from, targetPosition, t);
                transform.rotation = Quaternion.SlerpUnclamped(fromRotation, targetRotation, t);
            }, MicroAnimations.EaseStandard, MotionProfile.PanelMove);
        }

        public void ShowPanel()
        {
            _visible = true;
            gameObject.SetActive(true);
            var handler = VisibilityChanged;
            if (handler != null) handler(true);
        }

        public void HidePanel()
        {
            _visible = false;
            gameObject.SetActive(false);
            var handler = VisibilityChanged;
            if (handler != null) handler(false);
        }

        public void Toggle()
        {
            if (_visible) HidePanel(); else ShowPanel();
        }

        /// <summary>Applies comfort settings (distance/scale) to a floating panel.</summary>
        public void ApplyComfort()
        {
            var comfort = ComfortSettings.Instance;
            var tokens = Weft.Materials.DesignTokenImporter.GetOrFallback();
            float distance = tokens.PanelDistanceM * comfort.PanelDistance;
            var camera = Camera.main;
            if (camera == null) return;
            var forward = camera.transform.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude < 1e-4f) forward = Vector3.forward;
            forward.Normalize();
            transform.position = camera.transform.position + forward * distance + _floatingOffset;
            transform.rotation = Quaternion.LookRotation(forward, Vector3.up);
            transform.localScale = Vector3.one * tokens.PanelScale * comfort.PanelScale;
        }

        /// <summary>Resolves overlaps among open panels using ColliderService.</summary>
        public static void ResolveAllCollisions()
        {
            ColliderService.Resolve(OpenPanels);
        }
    }
}
