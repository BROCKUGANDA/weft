using UnityEngine;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Arena
{
    /// <summary>
    /// Candidate comparison view: renders MEASURED evaluation results only
    /// (EvaluationComparison from the API). When data is absent → EmptyState;
    /// nothing is ever fabricated to fill the matrix (repo rule 2/6).
    /// </summary>
    public sealed class CandidateComparer : MonoBehaviour
    {
        private ScoreMatrixView _matrix;

        private void Start()
        {
            _matrix = gameObject.GetComponent<ScoreMatrixView>() ?? gameObject.AddComponent<ScoreMatrixView>();
        }

        public void Render(EvaluationComparisonDto comparison)
        {
            if (_matrix == null) return;

            if (comparison == null || comparison.candidateIds.Length == 0 || comparison.metrics.Length == 0)
            {
                _matrix.ShowEmpty("No measured evaluation results for this run yet.");
                return;
            }
            _matrix.Show(comparison);
        }
    }
}
