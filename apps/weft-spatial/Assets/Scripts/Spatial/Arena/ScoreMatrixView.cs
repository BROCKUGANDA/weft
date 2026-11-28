using UnityEngine;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Arena
{
    /// <summary>
    /// Score matrix: candidates × metrics with bar lengths bound to measured
    /// values. Every bar carries its numeric label (color-independent).
    /// </summary>
    public sealed class ScoreMatrixView : MonoBehaviour
    {
        private DataTable _table;

        private void Awake()
        {
            if (_table == null)
            {
                var host = new GameObject("ScoreTable", typeof(RectTransform));
                host.transform.SetParent(transform, false);
                _table = DataTable.Create(host.transform, "Scores", new Vector2(640f, 320f));
            }
        }

        public void ShowEmpty(string explanation)
        {
            if (_table != null) _table.ClearRows();
            UiFactory.Label(transform, "EmptyMatrix", explanation, "body",
                new Vector2(0f, -60f), new Vector2(640f, 40f));
        }

        public void Show(EvaluationComparisonDto comparison)
        {
            if (_table == null) return;

            var headers = new string[comparison.metrics.Length + 1];
            headers[0] = "candidate";
            for (int j = 0; j < comparison.metrics.Length; j++) headers[j + 1] = comparison.metrics[j];

            var widths = new float[headers.Length];
            widths[0] = 200f;
            for (int j = 1; j < widths.Length; j++) widths[j] = 440f / (headers.Length - 1);

            _table.SetColumns(headers, widths);
            _table.ClearRows();

            for (int i = 0; i < comparison.candidateIds.Length; i++)
            {
                var row = new string[headers.Length];
                row[0] = comparison.candidateIds[i] ?? "—";
                for (int j = 0; j < comparison.metrics.Length; j++)
                {
                    var value = comparison.scores[i, j];
                    // "—" for unmeasured cells; bars would be fabricated data.
                    row[j + 1] = value == 0d ? "—" : value.ToString("0.###");
                }
                _table.AddRow(row, widths);
            }
        }
    }
}
