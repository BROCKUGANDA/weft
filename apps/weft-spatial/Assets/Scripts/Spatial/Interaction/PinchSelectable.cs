using System;
using UnityEngine;
using Weft.Audio;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Trigger/pinch selection with pointer-click fallback (ControllerFallback).
    /// Selection is broadcast so panels, nodes and agents share one model.
    /// </summary>
    public sealed class PinchSelectable : MonoBehaviour
    {
        public event Action<PinchSelectable> Selected;
        public event Action<PinchSelectable> Deselected;

        public bool IsSelected { get; private set; }
        public string Caption; // color-independent status text

        private InputStateMachine _state;

        private void Awake()
        {
            _state = new InputStateMachine();
        }

        public void SetSelectable(bool selectable)
        {
            _state.Transition(selectable ? InputState.Idle : InputState.Disabled);
        }

        public void Select()
        {
            if (_state.Current == InputState.Disabled || _state.Current == InputState.Blocked) return;
            IsSelected = true;
            _state.Transition(InputState.Selected);
            var handler = Selected;
            if (handler != null) handler(this);
        }

        public void Deselect()
        {
            if (!IsSelected) return;
            IsSelected = false;
            _state.Transition(InputState.Idle);
            var handler = Deselected;
            if (handler != null) handler(this);
        }

        /// <summary>Deliver a controller/pointer click (fallback path included).</summary>
        public void Click()
        {
            if (IsSelected) Deselect(); else Select();
            FeedbackAudio.Play(WeftCue.Selection, transform.position);
        }

        private static SpatialAudio _audio;
        private static SpatialAudio FeedbackAudio
        {
            get
            {
                if (_audio == null) _audio = new SpatialAudio(Spatial.Layout.ComfortSettings.Instance);
                return _audio;
            }
        }
    }
}
