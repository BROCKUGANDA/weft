using System;
using UnityEngine;
using Weft.Animation;
using Weft.Audio;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Grip/pointer grab with a controller-button equivalent (hold primary
    /// grip or left-mouse drag). Feedback is scale-echo, not a color-only
    /// state. Works through the shared InputStateMachine.
    /// </summary>
    public sealed class Grabbable : MonoBehaviour
    {
        public bool IsGrabbed { get; private set; }
        public event Action<Grabbable> Grabbed;
        public event Action<Grabbable> Released;

        private InputStateMachine _state;
        private Vector3 _grabOffset;
        private Quaternion _rotationOffset;
        private Transform _grabber;
        private Vector3 _baseScale;

        private void Awake()
        {
            _state = new InputStateMachine();
            _baseScale = transform.localScale;
        }

        public void BeginGrab(Transform grabber)
        {
            if (IsGrabbed || grabber == null) return;
            IsGrabbed = true;
            _grabber = grabber;
            _grabOffset = grabber.InverseTransformPoint(transform.position);
            _rotationOffset = Quaternion.Inverse(grabber.rotation) * transform.rotation;
            _state.Transition(InputState.Dragging);
            var handler = Grabbed;
            if (handler != null) handler(this);
        }

        public void EndGrab()
        {
            if (!IsGrabbed) return;
            IsGrabbed = false;
            _grabber = null;
            _state.Transition(InputState.Idle);
            var handler = Released;
            if (handler != null) handler(this);
        }

        private void Update()
        {
            if (!IsGrabbed || _grabber == null) return;
            transform.position = _grabber.TransformPoint(_grabOffset);
            transform.rotation = _grabber.rotation * _rotationOffset;
        }

        public void EchoScale(float t)
        {
            // Selection feedback: brief scale echo, disabled under reduced motion.
            if (MotionProfile.Intensity <= 0.01f) return;
            var target = _baseScale * (1f + 0.06f * t);
            transform.localScale = target;
        }

        public void PlaySelectFeedback()
        {
            SpatialAudioInstance.Play(WeftCue.Selection, transform.position);
            TransitionController.Play(gameObject, EchoScale, MicroAnimations.EaseSpring, MotionProfile.Acknowledge);
        }

        private static SpatialAudio _audio;
        private static SpatialAudio SpatialAudioInstance
        {
            get
            {
                if (_audio == null)
                {
                    _audio = new SpatialAudio(Spatial.Layout.ComfortSettings.Instance);
                }
                return _audio;
            }
        }
    }
}
