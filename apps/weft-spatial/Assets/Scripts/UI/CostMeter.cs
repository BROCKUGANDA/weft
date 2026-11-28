using UnityEngine;
using TMPro;
using Weft.Data;

namespace Weft.UI
{
    /// <summary>
    /// Cost meter: shows REAL usage from the API (UsageSummary) or event-carried
    /// budget warnings. Never displays fabricated progress or invented totals.
    /// </summary>
    public sealed class CostMeter : WeftPanel
    {
        private TMPro.TextMeshProUGUI _totalText;
        private RectTransform _barFill;
        private double _total;
        private double _cap;

        protected override void Awake()
        {
            base.Awake();
            SetTitle("Usage");
        }

        protected override void BuildContent()
        {
            if (ContentRoot == null) return;
            _totalText = UiFactory.Label(ContentRoot, "TotalText", "—", "heading-3",
                Vector2.zero, new Vector2(240f, 30f));
            var bar = UiFactory.Backing(ContentRoot, "Bar", new Vector2(0f, -30f), new Vector2(240f, 8f),
                ThemeManager.Instance.PanelMaterial);
            _barFill = new GameObject("Fill", typeof(RectTransform), typeof(UnityEngine.UI.Image)).GetComponent<RectTransform>();
            _barFill.SetParent(bar.transform, false);
            _barFill.anchorMin = Vector2.zero;
            _barFill.anchorMax = Vector2.one;
            _barFill.offsetMax = new Vector2(0f, 0f);
            _barFill.localScale = new Vector3(0f, 1f, 1f);
            var theme = ThemeManager.Instance.Active;
            _barFill.GetComponent<UnityEngine.UI.Image>().color = theme != null ? theme.accent : Color.cyan;

            UiFactory.Label(ContentRoot, "Caption", "Only recorded usage is shown; nothing is estimated here.",
                "caption", new Vector2(0f, -52f), new Vector2(240f, 24f));
        }

        public void Apply(UsageSummaryDto summary)
        {
            if (summary == null) return;
            _total = summary.totalCost;
            _cap = summary.budgetCap;
            Refresh();
        }

        /// <summary>Budget warnings arrive as real events; the meter reflects them.</summary>
        public void OnBudgetEvent(EventEnvelopeDto envelope)
        {
            if (envelope == null) return;
            if (envelope.type == "budget.warning" || envelope.type == "budget.exceeded")
            {
                var meta = envelope.meta;
                if (meta != null && meta.Kind == JsonKind.Object)
                {
                    var cost = meta.Num("totalCost", double.NaN);
                    if (!double.IsNaN(cost)) _total = cost;
                    var cap = meta.Num("budgetCap", double.NaN);
                    if (!double.IsNaN(cap)) _cap = cap;
                    Refresh();
                }
            }
        }

        private void Refresh()
        {
            if (_totalText == null) return;
            _totalText.SetText(FormatMoney(_total));
            if (_cap > 0 && _barFill != null)
            {
                _barFill.localScale = new Vector3(Mathf.Clamp01((float)(_total / _cap)), 1f, 1f);
            }
        }

        private static string FormatMoney(double value)
        {
            // Deterministic, allocation-on-change only (called on events).
            return "$" + value.ToString("0.00");
        }
    }
}
