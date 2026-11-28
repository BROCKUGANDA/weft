using UnityEngine;
using UnityEngine.XR;
using Weft.Core;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Every gesture has a controller/keyboard equivalent. This component maps
    /// physical controllers (or mouse/keyboard in the desktop-simulated rig)
    /// onto the interaction primitives, and drives the XR camera rig poses in
    /// desktop-sim mode. Uses the base UnityEngine.XR device API only — no
    /// PICO-specific dependency at this layer.
    /// </summary>
    public sealed class ControllerFallback : MonoBehaviour
    {
        [SerializeField] private XRNode handNode = XRNode.RightHand;

        private Pose _lastPose;
        private bool _gripHeld;
        private bool _triggerHeld;

        public bool GripHeld => _gripHeld;
        public bool TriggerHeld => _triggerHeld;
        public Pose CurrentPose => _lastPose;

        public event Action Gripped;
        public event Action Released;
        public event Action Triggered;

        private void Update()
        {
            ReadXrController();
            if (PicoPlatformAdapter.IsDesktopSimulated) ReadDesktopFallback();
        }

        private void ReadXrController()
        {
            var device = InputDevices.GetDeviceAtXRNode(handNode);
            if (device == null || !device.TryGetFeatureValue(CommonUsages.devicePosition, out var position)) return;
            device.TryGetFeatureValue(CommonUsages.deviceRotation, out var rotation);
            device.TryGetFeatureValue(CommonUsages.gripButton, out var grip);
            device.TryGetFeatureValue(CommonUsages.triggerButton, out var trigger);

            _lastPose = new Pose(device.TryGetFeatureValue(CommonUsages.devicePosition, out _) ? position : Vector3.zero, rotation);

            if (grip != _gripHeld)
            {
                _gripHeld = grip;
                if (grip) { var h = Gripped; if (h != null) h(); }
                else { var h = Released; if (h != null) h(); }
            }

            if (trigger != _triggerHeld)
            {
                _triggerHeld = trigger;
                if (trigger) { var h = Triggered; if (h != null) h(); }
            }
        }

        private void ReadDesktopFallback()
        {
            // Mouse-drag acts as grip; right-click acts as trigger. Both route
            // to whatever interactive object is under the pointer.
            bool mouseGrip = Input.GetMouseButton(0);
            bool mouseTrigger = Input.GetMouseButtonDown(1);
            if (mouseGrip != _gripHeld)
            {
                _gripHeld = mouseGrip;
                if (mouseGrip) { var h = Gripped; if (h != null) h(); RouteGrab(true); }
                else { var h = Released; if (h != null) h(); RouteGrab(false); }
            }
            if (mouseTrigger)
            {
                var h = Triggered;
                if (h != null) h();
                RouteTrigger();
            }
        }

        /// <summary>Routes the pointer to the Grabbable under the cursor.</summary>
        private void RouteGrab(bool begin)
        {
            var camera = Camera.main;
            if (camera == null) return;
            var ray = camera.ScreenPointToRay(Input.mousePosition);
            if (!Physics.Raycast(ray, out var hit, 12f)) return;
            var grabbable = hit.collider.GetComponentInParent<Grabbable>();
            if (grabbable == null) return;
            if (begin) grabbable.BeginGrab(camera.transform);
            else grabbable.EndGrab();
        }

        /// <summary>Routes the pointer to the PinchSelectable under the cursor.</summary>
        private void RouteTrigger()
        {
            var camera = Camera.main;
            if (camera == null) return;
            var ray = camera.ScreenPointToRay(Input.mousePosition);
            if (!Physics.Raycast(ray, out var hit, 12f)) return;
            var selectable = hit.collider.GetComponentInParent<PinchSelectable>();
            if (selectable != null) selectable.Click();
        }
    }
}
