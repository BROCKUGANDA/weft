using System;
using UnityEngine;
using Weft.Data;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Pull a checkpoint toward the user to open the branch-run flow
    /// (Replay → POST /replays/{runId}/branch). Gesture + controller fallback
    /// (B key / Branch button). Always ends in a ConfirmationSurface — a branch
    /// run is a consequential action.
    /// </summary>
    public sealed class PullToBranch : MonoBehaviour
    {
        public event Action<CheckpointDto> BranchRequested;

        public CheckpointDto Checkpoint { get; private set; }
        public float PullThreshold = 0.5f;

        private Vector3 _anchor;
        private bool _engaged;

        public void Bind(CheckpointDto checkpoint)
        {
            Checkpoint = checkpoint;
            _anchor = transform.position;
        }

        public void Engage()
        {
            _engaged = true;
            _anchor = transform.position;
        }

        public void Release()
        {
            if (!_engaged) return;
            _engaged = false;

            float pull = Vector3.Distance(Camera.main != null ? Camera.main.transform.position : Vector3.zero, transform.position);
            float anchorPull = Vector3.Distance(Camera.main != null ? Camera.main.transform.position : Vector3.zero, _anchor);
            if (anchorPull - pull > PullThreshold)
            {
                var handler = BranchRequested;
                if (handler != null) handler(Checkpoint);
            }
            transform.position = _anchor;
        }

        public void TriggerFromController()
        {
            // Controller fallback: no pull physics required.
            var handler = BranchRequested;
            if (handler != null) handler(Checkpoint);
        }

        private void Update()
        {
            if (_engaged)
            {
                var camera = Camera.main;
                if (camera != null)
                {
                    var toward = Vector3.Lerp(transform.position, camera.transform.position, 0.02f);
                    transform.position = toward;
                }
            }

            // Controller fallback for the pull gesture.
            if (Input.GetKeyDown(KeyCode.B)) TriggerFromController();
        }
    }
}
