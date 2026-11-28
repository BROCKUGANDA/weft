using UnityEngine;
using UnityEngine.XR;
using Weft.Core;

namespace Weft.Spatial.Loom
{
    /// <summary>
    /// The camera rig: pivot (moved by SpatialNavigation), head camera, and two
    /// controller anchors. On device the head/controllers track the XR devices;
    /// in the desktop-simulated rig (PICO SDK absent) head pose follows
    /// mouse-look + WASD and the mode is always labelled on screen.
    /// </summary>
    public sealed class CameraRig : MonoBehaviour
    {
        [SerializeField] private Transform pivot;
        [SerializeField] private Camera headCamera;
        [SerializeField] private Transform leftHand;
        [SerializeField] private Transform rightHand;

        public Transform Pivot => pivot;
        public Camera Head => headCamera;

        private float _yaw;
        private float _pitch;

        private void Awake()
        {
            if (pivot == null) pivot = transform;
            if (headCamera == null) headCamera = GetComponentInChildren<Camera>();
        }

        private void Start()
        {
            var tokens = Weft.Materials.DesignTokenImporter.GetOrFallback();
            if (headCamera != null)
            {
                headCamera.fieldOfView = tokens.DefaultFieldOfView;
            }
        }

        private void Update()
        {
            if (PicoPlatformAdapter.IsDesktopSimulated)
            {
                UpdateDesktopSim();
            }
            else
            {
                UpdateTracked();
            }
        }

        private void UpdateTracked()
        {
            // Base XR device API: HMD + controller poses (OpenXR / PICO alike).
            var head = InputDevices.GetDeviceAtXRNode(XRNode.Head);
            if (head != null && head.TryGetFeatureValue(CommonUsages.devicePosition, out var headPos))
            {
                head.TryGetFeatureValue(CommonUsages.deviceRotation, out var headRot);
                if (headCamera != null)
                {
                    headCamera.transform.localPosition = headPos;
                    headCamera.transform.localRotation = headRot;
                }
            }
            UpdateHand(leftHand, XRNode.LeftHand);
            UpdateHand(rightHand, XRNode.RightHand);
        }

        private static void UpdateHand(Transform hand, XRNode node)
        {
            if (hand == null) return;
            var device = InputDevices.GetDeviceAtXRNode(node);
            if (device != null && device.TryGetFeatureValue(CommonUsages.devicePosition, out var pos))
            {
                device.TryGetFeatureValue(CommonUsages.deviceRotation, out var rot);
                hand.localPosition = pos;
                hand.localRotation = rot;
            }
        }

        private void UpdateDesktopSim()
        {
            if (headCamera == null) return;

            // Mouse look (drag) + WASD glide. Deliberately damped.
            if (Input.GetMouseButton(1))
            {
                _yaw += Input.GetAxis("Mouse X") * 2f;
                _pitch = Mathf.Clamp(_pitch - Input.GetAxis("Mouse Y") * 2f, -80f, 80f);
            }
            headCamera.transform.localRotation = Quaternion.Euler(_pitch, _yaw, 0f);

            var move = new Vector3(Input.GetAxis("Horizontal"), 0f, Input.GetAxis("Vertical")) * Time.deltaTime * 1.5f;
            if (move.sqrMagnitude > 1e-6f)
            {
                pivot.position += pivot.rotation * move;
            }
        }

        /// <summary>Comfort: instant recentring of the rig around the user (no camera snap).</summary>
        public void Recenter()
        {
            if (headCamera == null) return;
            var cameraWorld = headCamera.transform.position;
            var forward = headCamera.transform.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude < 1e-4f) forward = Vector3.forward;
            forward.Normalize();
            pivot.rotation = Quaternion.LookRotation(forward, Vector3.up);
            pivot.position -= new Vector3(cameraWorld.x, 0f, cameraWorld.z);
        }
    }
}
