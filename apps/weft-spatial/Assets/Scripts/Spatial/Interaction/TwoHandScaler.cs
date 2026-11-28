using System;
using UnityEngine;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Two-hand scale gesture (both grips) with a keyboard/pointer equivalent:
    /// hold Shift and scroll, or use the panel's scale slider — every gesture
    /// has a controller fallback.
    /// </summary>
    public sealed class TwoHandScaler : MonoBehaviour
    {
        public event Action<float> Scaled;

        private Transform _handA;
        private Transform _handB;
        private float _startDistance;
        private Vector3 _startScale;

        public void Begin(Transform handA, Transform handB)
        {
            if (handA == null || handB == null) return;
            _handA = handA;
            _handB = handB;
            _startDistance = Vector3.Distance(handA.position, handB.position);
            _startScale = transform.localScale;
        }

        public void UpdateFromHands()
        {
            if (_handA == null || _handB == null || _startDistance < 1e-4f) return;
            float now = Vector3.Distance(_handA.position, _handB.position);
            ApplyScale(now / _startDistance);
        }

        public void End()
        {
            _handA = null;
            _handB = null;
        }

        public void ApplyScale(float factor)
        {
            var scaled = transform.localScale * Mathf.Clamp(factor, 0.5f, 2f);
            // Comfort guard: panels never shrink below readable or grow past reach.
            scaled = Vector3.Max(scaled, Vector3.one * 0.5f);
            scaled = Vector3.Min(scaled, Vector3.one * 2.5f);
            transform.localScale = scaled;
            var handler = Scaled;
            if (handler != null) handler(factor);
        }

        private void Update()
        {
            if (_handA != null && _handB != null) UpdateFromHands();

            // Desktop fallback: Shift + scroll scales the bound object.
            float scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f && (Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift)))
            {
                ApplyScale(1f + scroll * 0.05f);
            }
        }
    }
}
