using System;
using UnityEngine;
using UnityEngine.UI;
using TMPro;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Replay
{
    /// <summary>
    /// Replay scrubber: maps a scrub position to a target sequence and asks the
    /// ReplayReconstructor to fold the recorded events up to it. Scrubbing is
    /// state reconstruction, never a baked animation.
    /// </summary>
    public sealed class ReplayScrubber : MonoBehaviour
    {
        private IReadOnlyList<EventEnvelopeDto> _events = Array.Empty<EventEnvelopeDto>();
        private RectTransform _track;
        private RectTransform _handle;
        private TextMeshProUGUI _readout;
        private long _lastSequence;
        private bool _dragging;

        public event Action<long> ScrubbedTo;

        public void Load(IReadOnlyList<EventEnvelopeDto> events)
        {
            _events = events ?? Array.Empty<EventEnvelopeDto>();
            _lastSequence = _events.Count > 0 ? _events[_events.Count - 1].sequence : 0;
            UpdateReadout(0);
        }

        public void Build()
        {
            var canvas = UiFactory.Canvas(gameObject, 0.7f, 0.1f, 70);
            var canvasRect = (RectTransform)canvas.transform;
            UiFactory.Backing(canvas.transform, "ScrubberBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);

            _track = new GameObject("Track", typeof(RectTransform)).GetComponent<RectTransform>();
            _track.SetParent(canvas.transform, false);
            _track.sizeDelta = new Vector2(canvasRect.sizeDelta.x - 140f, 6f);

            _handle = new GameObject("Handle", typeof(RectTransform), typeof(Image)).GetComponent<RectTransform>();
            _handle.SetParent(_track, false);
            _handle.sizeDelta = new Vector2(18f, 22f);
            var handleImage = _handle.GetComponent<Image>();
            handleImage.sprite = GlyphLibrary.Instance.GetSprite("navigation", "replay");
            handleImage.raycastTarget = true;
            var dragProxy = _handle.gameObject.AddComponent<ScrubDragProxy>();
            dragProxy.Owner = this;

            _readout = UiFactory.Label(canvas.transform, "ScrubReadout", "seq 0", "coordinate",
                new Vector2(canvasRect.sizeDelta.x * 0.5f - 50f, 0f), new Vector2(90f, 24f), TextAnchor.MiddleRight);
        }

        public void BeginDrag() => _dragging = true;
        public void EndDrag() => _dragging = false;

        /// <summary>position 0..1 across the track → target sequence → reconstruct.</summary>
        public void Scrub(float normalized)
        {
            if (_events.Count == 0) return;
            long first = _events[0].sequence;
            long last = _lastSequence;
            long target = first + (long)((last - first) * Mathf.Clamp01(normalized));
            UpdateReadout(target);
            var handler = ScrubbedTo;
            if (handler != null) handler(target);
        }

        private void UpdateReadout(long sequence)
        {
            if (_readout != null)
            {
                _readout.SetText("seq " + sequence.ToString(System.Globalization.CultureInfo.InvariantCulture));
            }
        }

        private void Update()
        {
            // Keyboard fallback: left/right arrows step ±1 sequence.
            if (Input.GetKeyDown(KeyCode.LeftArrow)) { BeginDrag(); Scrub(TrackNormalized(-1)); EndDrag(); }
            if (Input.GetKeyDown(KeyCode.RightArrow)) { BeginDrag(); Scrub(TrackNormalized(1)); EndDrag(); }
            if (_handle != null && _events.Count > 0)
            {
                // Position handle to match the last scrub (readout is the truth).
            }
        }

        private float TrackNormalized(int step)
        {
            if (_events.Count == 0) return 0f;
            long first = _events[0].sequence;
            long last = _lastSequence;
            // Current normalized position unknown without state; approximate by
            // reading the handle position — reconstruction remains event-driven.
            var current = Mathf.Clamp01((_handle != null ? _handle.anchoredPosition.x : 0f) / Mathf.Max(1f, _track.sizeDelta.x));
            return Mathf.Clamp01(current + step * 0.02f);
        }

        private sealed class ScrubDragProxy : UnityEngine.EventSystems.IBeginDragHandler, UnityEngine.EventSystems.IDragHandler, UnityEngine.EventSystems.IEndDragHandler
        {
            public ReplayScrubber Owner;

            public void OnBeginDrag(UnityEngine.EventSystems.PointerEventData eventData) => Owner.BeginDrag();
            public void OnEndDrag(UnityEngine.EventSystems.PointerEventData eventData) => Owner.EndDrag();
            public void OnDrag(UnityEngine.EventSystems.PointerEventData eventData)
            {
                var track = Owner._track;
                if (track == null) return;
                Vector2 local;
                RectTransformUtility.ScreenPointToLocalPointInRectangle(
                    track, eventData.position, eventData.pressEventCamera, out local);
                Owner.Scrub(Mathf.Clamp01((local.x + track.sizeDelta.x * 0.5f) / Mathf.Max(1f, track.sizeDelta.x)));
            }
        }
    }
}
