using System;
using UnityEngine;
using TMPro;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// Approval queue panel: pending approvals bound to real approval.requested
    /// events / API list. Decisions route through ConfirmationSurface and the
    /// approvals API — never client-side shortcuts.
    /// </summary>
    public sealed class ApprovalQueuePanel : WeftPanel
    {
        private struct QueueEntry
        {
            public ApprovalRequestDto Request;
            public GameObject Row;
        }

        private readonly System.Collections.Generic.List<QueueEntry> _queue =
            new System.Collections.Generic.List<QueueEntry>(8);

        private RectTransform _listRoot;
        private TextMeshProUGUI _emptyLabel;

        public event Action<ApprovalRequestDto> ApprovalDecision;

        protected override void Awake()
        {
            base.Awake();
            SetTitle("Approvals");
        }

        protected override void BuildContent()
        {
            if (ContentRoot == null) return;
            _listRoot = new GameObject("QueueList", typeof(RectTransform)).GetComponent<RectTransform>();
            _listRoot.SetParent(ContentRoot, false);
            _listRoot.sizeDelta = new Vector2(480f, 240f);

            _emptyLabel = UiFactory.Label(ContentRoot, "QueueEmpty", "No pending approvals.", "body",
                new Vector2(0f, -120f), new Vector2(480f, 30f), TextAnchor.MiddleCenter);
        }

        /// <summary>Called by ExecutionAnimator when approval.requested arrives.</summary>
        public void Enqueue(EventEnvelopeDto envelope)
        {
            if (envelope == null || string.IsNullOrEmpty(envelope.eventId)) return;
            var request = new ApprovalRequestDto
            {
                id = envelope.eventId,
                runId = envelope.runId,
                nodeId = envelope.nodeId,
                status = "pending",
                requiredRole = "reviewer",
                requiredApprovals = 1,
                receivedApprovals = 0,
                summary = envelope.payloadRef
            };
            AddRow(request);
        }

        public void AddRow(ApprovalRequestDto request)
        {
            if (_listRoot == null || request == null) return;
            if (_emptyLabel != null) _emptyLabel.gameObject.SetActive(false);

            var row = new GameObject("approval:" + request.id, typeof(RectTransform));
            row.transform.SetParent(_listRoot, false);
            var rowRect = (RectTransform)row.transform;
            rowRect.sizeDelta = new Vector2(480f, 54f);
            rowRect.anchoredPosition = new Vector2(0f, -58f * _queue.Count);

            UiFactory.Label(row.transform, "ApprovalTitle",
                "approval " + request.id + " · " + request.requiredRole, "body",
                new Vector2(0f, 10f), new Vector2(300f, 24f), TextAnchor.MiddleLeft);
            var summary = string.IsNullOrEmpty(request.summary) ? "no payload reference" : request.summary;
            UiFactory.Label(row.transform, "ApprovalSummary", summary, "body-small",
                new Vector2(0f, -10f), new Vector2(300f, 22f), TextAnchor.MiddleLeft);

            var approveButton = WeftButton.Create(row.transform, "ApproveButton", "Review", () => Confirm(request, true));
            ((RectTransform)approveButton.transform).anchoredPosition = new Vector2(180f, 0f);

            _queue.Add(new QueueEntry { Request = request, Row = row });
        }

        private void Confirm(ApprovalRequestDto request, bool approve)
        {
            ConfirmationSurface.Request(
                (approve ? "Approve" : "Reject") + " " + request.id + "?",
                "Your decision binds to the operation fingerprint recorded by the platform. " +
                "Reviewers cannot authorize operations outside the recorded fingerprint (platform rule).",
                () =>
                {
                    var handler = ApprovalDecision;
                    if (handler != null) handler(request);
                });
        }

        /// <summary>approval.completed event: remove from queue with its real outcome.</summary>
        public void Resolve(string approvalId)
        {
            for (int i = _queue.Count - 1; i >= 0; i--)
            {
                if (string.Equals(_queue[i].Request.id, approvalId, StringComparison.Ordinal))
                {
                    if (_queue[i].Row != null) Destroy(_queue[i].Row);
                    _queue.RemoveAt(i);
                }
            }
            if (_queue.Count == 0 && _emptyLabel != null) _emptyLabel.gameObject.SetActive(true);
        }

        public int PendingCount => _queue.Count;
    }
}
