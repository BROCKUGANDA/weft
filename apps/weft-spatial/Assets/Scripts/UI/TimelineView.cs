using System;
using UnityEngine;
using TMPro;
using Weft.Data;
using Weft.Domain;

namespace Weft.UI
{
    /// <summary>
    /// Trace Explorer timeline: a horizontal strip of real sequence events.
    /// Selecting a tick highlights the corresponding spatial object (via the
    /// event's node/agent binding) — this is the trace-to-spatial link.
    /// </summary>
    public sealed class TimelineView : WeftPanel
    {
        private struct Tick
        {
            public EventEnvelopeDto Envelope;
            public GameObject Handle;
        }

        private readonly System.Collections.Generic.List<Tick> _ticks = new System.Collections.Generic.List<Tick>(64);
        private RectTransform _strip;
        private TMPro.TextMeshProUGUI _detail;

        public event Action<EventEnvelopeDto> TraceSelected;

        protected override void Awake()
        {
            base.Awake();
            SetTitle("Trace Explorer");
        }

        protected override void BuildContent()
        {
            if (ContentRoot == null) return;
            var strip = new GameObject("Strip", typeof(RectTransform));
            strip.transform.SetParent(ContentRoot, false);
            _strip = (RectTransform)strip.transform;
            _strip.sizeDelta = new Vector2(640f, 26f);

            _detail = UiFactory.Label(ContentRoot, "Detail", "Select an event to highlight its object in space.",
                "body-small", new Vector2(0f, -40f), new Vector2(640f, 60f));
        }

        /// <summary>Rebuilds the strip from real envelopes (event history or live).</summary>
        public void LoadTimeline(IReadOnlyList<EventEnvelopeDto> events)
        {
            if (_strip == null || events == null) return;

            for (int i = 0; i < _ticks.Count; i++)
            {
                if (_ticks[i].Handle != null) Destroy(_ticks[i].Handle);
            }
            _ticks.Clear();

            if (events.Count == 0)
            {
                EmptyState.ShowIn(_strip, "No events recorded for this run yet.");
                return;
            }

            float spacing = 640f / Mathf.Max(1, events.Count - 1);
            for (int i = 0; i < events.Count; i++)
            {
                var envelope = events[i];
                var handle = new GameObject("tick:" + envelope.sequence, typeof(RectTransform), typeof(UnityEngine.UI.Image));
                handle.transform.SetParent(_strip, false);
                var rect = (RectTransform)handle.transform;
                rect.sizeDelta = new Vector2(8f, 18f);
                rect.anchoredPosition = new Vector2(-320f + spacing * i, 0f);
                var image = handle.GetComponent<UnityEngine.UI.Image>();
                image.sprite = GlyphLibrary.Instance.GetSprite("states", TickGlyph(envelope.type));
                image.raycastTarget = true;

                var tick = new Tick { Envelope = envelope, Handle = handle };
                _ticks.Add(tick);
                WireTick(handle, envelope);
            }
        }

        private static string TickGlyph(string eventType)
        {
            switch (VisualStateMapper.ScopeOf(eventType))
            {
                case EventScope.AgentRun: return "active";
                case EventScope.ToolRun: return "processing";
                case EventScope.Approval: return "paused";
                case EventScope.Run: return "success";
                default: return "dormant";
            }
        }

        private void WireTick(GameObject handle, EventEnvelopeDto envelope)
        {
            var proxy = handle.AddComponent<TickProxy>();
            proxy.Owner = this;
            proxy.Envelope = envelope;
        }

        private void OnTickClicked(EventEnvelopeDto envelope)
        {
            if (_detail != null)
            {
                _detail.SetText(
                    (envelope.type ?? "?") + " · seq " + envelope.sequence.ToString(System.Globalization.CultureInfo.InvariantCulture) +
                    (string.IsNullOrEmpty(envelope.nodeId) ? string.Empty : " · node " + envelope.nodeId) +
                    (string.IsNullOrEmpty(envelope.payloadRef) ? string.Empty : " · payload " + envelope.payloadRef));
            }
            var handler = TraceSelected;
            if (handler != null) handler(envelope);
        }

        private sealed class TickProxy : UnityEngine.EventSystems.IPointerClickHandler
        {
            public TimelineView Owner;
            public EventEnvelopeDto Envelope;

            public void OnPointerClick(UnityEngine.EventSystems.PointerEventData eventData)
            {
                Owner.OnTickClicked(Envelope);
            }
        }
    }
}
