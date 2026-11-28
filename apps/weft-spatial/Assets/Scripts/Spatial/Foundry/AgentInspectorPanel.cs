using UnityEngine;
using TMPro;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Foundry
{
    /// <summary>
    /// Agent inspector panel: real fields of the selected agent (identity,
    /// lifecycle, version) plus its server-issued validation report. No
    /// invented metrics; unknown fields render as "—".
    /// </summary>
    public sealed class AgentInspectorPanel : WeftPanel
    {
        private TextMeshProUGUI _nameText;
        private TextMeshProUGUI _detailText;
        private DataTable _validationTable;

        protected override void Awake()
        {
            base.Awake();
            SetTitle("Agent Inspector");
        }

        protected override void BuildContent()
        {
            if (ContentRoot == null) return;

            _nameText = UiFactory.Label(ContentRoot, "AgentName", "—", "heading-2",
                Vector2.zero, new Vector2(480f, 34f));

            _detailText = UiFactory.Label(ContentRoot, "AgentDetail", string.Empty, "body",
                new Vector2(0f, -44f), new Vector2(480f, 110f));

            var tableHost = new GameObject("ValidationTable", typeof(RectTransform));
            tableHost.transform.SetParent(ContentRoot, false);
            var tableRect = (RectTransform)tableHost.transform;
            tableRect.anchoredPosition = new Vector2(0f, -160f);
            _validationTable = DataTable.Create(tableHost.transform, "Validation", new Vector2(480f, 180f));
            _validationTable.SetColumns(
                new[] { "code", "severity", "message" },
                new[] { 150f, 80f, 250f });
        }

        public void ShowAgent(AgentDto agent)
        {
            if (_nameText == null) return;
            if (agent == null)
            {
                EmptyState.ShowIn(ContentRoot, "No agent selected.");
                return;
            }

            _nameText.SetText(string.IsNullOrEmpty(agent.name) ? agent.id : agent.name);
            _detailText.SetText(
                "id: " + Safe(agent.id) + "\n" +
                "role: " + Safe(agent.roleTemplate) + "\n" +
                "lifecycle: " + Safe(agent.lifecycleState) + "\n" +
                "version: " + Safe(agent.currentVersionId));
        }

        /// <summary>Server-issued validation report only (client never invents issues).</summary>
        public void ShowValidation(ValidationReportDto report)
        {
            if (_validationTable == null) return;
            _validationTable.ClearRows();
            if (report == null || report.issues.Count == 0)
            {
                _validationTable.AddRow(new[] { "—", "—", "No server-reported issues" },
                    new[] { 150f, 80f, 250f });
                return;
            }
            for (int i = 0; i < report.issues.Count && i < 8; i++)
            {
                var issue = report.issues[i];
                _validationTable.AddRow(new[] { issue.code, issue.severity.ToString(), issue.message },
                    new[] { 150f, 80f, 250f });
            }
        }

        private static string Safe(string value)
        {
            return string.IsNullOrEmpty(value) ? "—" : value;
        }
    }
}
