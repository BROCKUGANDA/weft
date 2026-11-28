using System;
using UnityEngine;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// The full input state vocabulary. Every interaction surface exposes its
    /// state through this machine so status is color-independent (state drives
    /// glyph + label + shape, not just color).
    /// </summary>
    public enum InputState
    {
        Idle, Hover, Gaze, Selected, Pressed, Pinching, Dragging,
        Scaling, Rotation, Disabled, Blocked, Processing, Error, Success
    }

    /// <summary>
    /// Deterministic input state machine shared by all interactive objects.
    /// Invalid transitions resolve to the closest valid state instead of
    /// throwing (rule: never crash on optional input hardware).
    /// </summary>
    public sealed class InputStateMachine
    {
        public event Action<InputState, InputState> StateChanged;

        public InputState Current { get; private set; } = InputState.Idle;

        private static readonly InputState[][] AllowedTransitions =
        {
            // Idle
            new[] { InputState.Hover, InputState.Gaze, InputState.Pressed, InputState.Disabled, InputState.Blocked },
            // Hover
            new[] { InputState.Idle, InputState.Pressed, InputState.Dragging, InputState.Disabled, InputState.Blocked, InputState.Gaze },
            // Gaze
            new[] { InputState.Idle, InputState.Hover, InputState.Selected, InputState.Disabled, InputState.Blocked },
            // Selected
            new[] { InputState.Idle, InputState.Pressed, InputState.Dragging, InputState.Scaling, InputState.Rotation, InputState.Disabled, InputState.Blocked, InputState.Processing },
            // Pressed
            new[] { InputState.Idle, InputState.Hover, InputState.Dragging, InputState.Pinching, InputState.Error, InputState.Success },
            // Pinching
            new[] { InputState.Pressed, InputState.Scaling, InputState.Dragging, InputState.Idle, InputState.Error },
            // Dragging
            new[] { InputState.Idle, InputState.Hover, InputState.Pressed, InputState.Scaling, InputState.Success, InputState.Error },
            // Scaling
            new[] { InputState.Dragging, InputState.Idle, InputState.Hover, InputState.Success },
            // Rotation
            new[] { InputState.Idle, InputState.Hover, InputState.Selected, InputState.Success },
            // Disabled
            new[] { InputState.Idle },
            // Blocked
            new[] { InputState.Idle, InputState.Error },
            // Processing
            new[] { InputState.Success, InputState.Error, InputState.Idle },
            // Error
            new[] { InputState.Idle, InputState.Disabled, InputState.Processing },
            // Success
            new[] { InputState.Idle }
        };

        public bool CanTransition(InputState from, InputState to)
        {
            var allowed = AllowedTransitions[(int)from];
            for (int i = 0; i < allowed.Length; i++)
            {
                if (allowed[i] == to) return true;
            }
            return false;
        }

        /// <summary>Applies the transition when valid; returns the resulting state.</summary>
        public InputState Transition(InputState to)
        {
            if (to == Current) return Current;
            if (!CanTransition(Current, to))
            {
                // Recover through Idle rather than desynchronizing UI state.
                Emit(Current, InputState.Idle);
                Current = InputState.Idle;
            }
            Emit(Current, to);
            Current = to;
            return Current;
        }

        public void Force(InputState to)
        {
            if (to == Current) return;
            Emit(Current, to);
            Current = to;
        }

        private void Emit(InputState from, InputState to)
        {
            var handler = StateChanged;
            if (handler != null) handler(from, to);
        }
    }
}
