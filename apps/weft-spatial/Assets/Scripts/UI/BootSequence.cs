using UnityEngine;
using TMPro;
using Weft.Core;

namespace Weft.UI
{
    /// <summary>
    /// Boot sequence UI: 10 named stages, each with its real state, plus the
    /// recovery screen path on failure and the SIMULATION badge in demo mode.
    /// </summary>
    public sealed class BootSequence : MonoBehaviour, IBootStageReporter
    {
        private RectTransform _listRoot;
        private StatusPill[] _stagePills;
        private TMPro.TextMeshProUGUI _detailText;
        private GameObject _simulationBadge;
        private string[] _stageNames =
        {
            "Runtime & XR", "Design tokens", "Theme", "Materials", "Glyphs",
            "Audio", "Local store", "API", "Event stream", "Environment"
        };

        private void Start()
        {
            Build();
            _app = FindFirstObjectByType<WeftApp>(FindObjectsInactive.Include);
        }

        private WeftApp _app;

        private void Build()
        {
            var canvas = UiFactory.Canvas(gameObject, 0.8f, 0.6f, 60);
            var canvasRect = (RectTransform)canvas.transform;

            UiFactory.Backing(canvas.transform, "BootBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);

            var emblem = UiFactory.Glyph(canvas.transform, "Emblem", "brand", "emblem",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 60f), new Vector2(48f, 48f),
                ThemeManager.Instance.Active != null ? ThemeManager.Instance.Active.accent : Color.cyan);
            if (emblem == null)
            {
                // Brand marks ship with the app; absence is a packaging error
                // surfaced as text, never a crash.
                UiFactory.Label(canvas.transform, "EmblemFallback", "WEFT", "display-l",
                    new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 60f), new Vector2(200f, 44f), TextAnchor.MiddleCenter);
            }

            UiFactory.Label(canvas.transform, "BootTitle", "WEFT Spatial", "heading-1",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 100f), new Vector2(canvasRect.sizeDelta.x, 40f), TextAnchor.MiddleCenter);

            _simulationBadge = UiFactory.Backing(canvas.transform, "SimulationBadge",
                new Vector2(0f, canvasRect.sizeDelta.y * 0.5f - 130f), new Vector2(280f, 30f),
                ThemeManager.Instance.PanelMaterial);
            _simulationBadge.SetActive(false);
            UiFactory.Label(_simulationBadge.transform, "SimulationText", "SIMULATION MODE — offline demo data", "micro-label",
                Vector2.zero, new Vector2(276f, 26f), TextAnchor.MiddleCenter);

            _listRoot = new GameObject("StageList", typeof(RectTransform)).GetComponent<RectTransform>();
            _listRoot.SetParent(canvas.transform, false);
            _listRoot.sizeDelta = new Vector2(canvasRect.sizeDelta.x - 60f, 260f);
            _listRoot.anchoredPosition = new Vector2(0f, -20f);

            _stagePills = new StatusPill[10];
            for (int i = 0; i < 10; i++)
            {
                var pill = StatusPill.Create(_listRoot, "stage" + i, (i + 1) + ". " + _stageNames[i], "offline");
                var rect = (RectTransform)pill.transform;
                rect.anchorMin = new Vector2(0f, 1f);
                rect.anchorMax = new Vector2(1f, 1f);
                rect.sizeDelta = new Vector2(0f, 26f);
                rect.anchoredPosition = new Vector2(0f, -28f * i);
                _stagePills[i] = pill;
            }

            _detailText = UiFactory.Label(canvas.transform, "BootDetail", string.Empty, "diagnostic",
                new Vector2(0f, -canvasRect.sizeDelta.y * 0.5f + 50f), new Vector2(canvasRect.sizeDelta.x - 40f, 60f));

            if (PicoPlatformAdapter.IsDesktopSimulated)
            {
                UiFactory.Label(canvas.transform, "PlatformBadge", PicoPlatformAdapter.PlatformBadge(), "caption",
                    new Vector2(0f, -canvasRect.sizeDelta.y * 0.5f + 22f), new Vector2(canvasRect.sizeDelta.x - 40f, 22f), TextAnchor.MiddleCenter);
            }
        }

        // -------------------------------------------------- IBootStageReporter --

        public void OnStageBegin(WeftBootStage stage, string label)
        {
            if (_stagePills == null || (int)stage >= _stagePills.Length) return;
            _stagePills[(int)stage].SetRole("pending", (int)stage + 1 + ". " + label + " — running");
        }

        public void OnStageEnd(WeftBootStage stage, StageState state, string detail, string diagnosticRef)
        {
            if (_stagePills == null || (int)stage >= _stagePills.Length) return;

            string role;
            switch (state)
            {
                case StageState.Success: role = "success"; break;
                case StageState.Warning: role = "warning"; break;
                case StageState.Failed: role = "critical"; break;
                default: role = "offline"; break;
            }
            var pill = _stagePills[(int)stage];
            string stateLabel;
            switch (state)
            {
                case StageState.Success: stateLabel = " done"; break;
                case StageState.Warning: stateLabel = " warn"; break;
                case StageState.Failed: stateLabel = " FAIL"; break;
                default: stateLabel = " idle"; break;
            }
            pill.SetRole(role, (int)stage + 1 + ". " + _stageNames[(int)stage] + stateLabel);

            if (_detailText != null && !string.IsNullOrEmpty(detail))
            {
                _detailText.SetText(detail + "  [" + diagnosticRef + "]");
            }
        }

        public void OnBootFailed(string diagnosticRef, string message, string correlationId)
        {
            // Recovery screen with a real retry action that re-runs the boot
            // stages (no fake success, no silent continue).
            ErrorScreen.Show(diagnosticRef, message, null);
            if (_app != null) ErrorScreen.AttachRetry(_app);
        }

        public void OnBootComplete(bool simulated)
        {
            if (simulated && _simulationBadge != null) _simulationBadge.SetActive(true);
            if (_detailText != null) _detailText.SetText("Ready.");
        }
    }
}
