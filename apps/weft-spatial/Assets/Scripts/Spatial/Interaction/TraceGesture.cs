using System;
using System.Collections.Generic;
using UnityEngine;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// Thumbstroke trace gesture (draw a line across the touchpad / mouse trail
    /// while holding T) — used to trace a path through the weave and to select
    /// the Trace Explorer target. Falls back to a plain button sequence.
    /// </summary>
    public sealed class TraceGesture : MonoBehaviour
    {
        public event Action<IReadOnlyList<Vector3>> TraceCompleted;

        private readonly List<Vector3> _samples = new List<Vector3>(32);
        private bool _tracing;
        private float _lastSampleTime;
        private const float SampleInterval = 0.05f;
        private const float MinTraceLength = 0.15f;

        public bool IsTracing => _tracing;
        public IReadOnlyList<Vector3> Samples => _samples;

        public void BeginTrace()
        {
            _tracing = true;
            _samples.Clear();
            _lastSampleTime = 0f;
        }

        public void EndTrace()
        {
            if (!_tracing) return;
            _tracing = false;
            float length = 0f;
            for (int i = 1; i < _samples.Count; i++)
            {
                length += Vector3.Distance(_samples[i - 1], _samples[i]);
            }
            if (length >= MinTraceLength)
            {
                var handler = TraceCompleted;
                if (handler != null) handler(_samples);
            }
            _samples.Clear();
        }

        private void Update()
        {
            // Keyboard fallback: hold T and move the pointer to trace.
            if (Input.GetKeyDown(KeyCode.T)) BeginTrace();
            if (Input.GetKeyUp(KeyCode.T)) EndTrace();

            if (!_tracing) return;
            _lastSampleTime += Time.deltaTime;
            if (_lastSampleTime < SampleInterval) return;
            _lastSampleTime = 0f;

            var camera = Camera.main;
            if (camera == null) return;
            // Sample the controller pointer if present, else the gaze point.
            var origin = camera.transform.position;
            var direction = camera.transform.forward;
            if (Physics.Raycast(origin, direction, out var hit, 8f))
            {
                _samples.Add(hit.point);
                if (_samples.Count > 64) _samples.RemoveAt(0);
            }
        }
    }
}
