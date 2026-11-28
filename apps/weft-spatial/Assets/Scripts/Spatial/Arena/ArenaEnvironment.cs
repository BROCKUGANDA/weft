using System;
using System.Collections;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.UI;

namespace Weft.Spatial.Arena
{
    /// <summary>
    /// Arena environment: side-by-side candidate comparison of MEASURED
    /// evaluation results. Loads an evaluation run via the API; demo mode shows
    /// an explicitly-labelled empty matrix (demo data contains no evaluations).
    /// </summary>
    public sealed class ArenaEnvironment : MonoBehaviour
    {
        private CandidateComparer _comparer;

        private void Start()
        {
            _comparer = gameObject.GetComponent<CandidateComparer>() ?? gameObject.AddComponent<CandidateComparer>();
            StartCoroutine(LoadEvaluation());
        }

        private IEnumerator LoadEvaluation()
        {
            if (ServiceLocator.TryGet<Config>(out var config) && config.DemoMode)
            {
                _comparer.Render(null); // honest empty matrix, labelled by the environment
                yield break;
            }

            if (!ServiceLocator.TryGet<ApiClient>(out var api)) yield break;

            var task = api.GetAsync("/evaluations/runs");
            while (!task.IsCompleted) yield return null;

            var result = task.Result;
            if (!result.Ok || result.Body == null)
            {
                EmptyState.ShowIn(null, "Evaluations unavailable: " +
                    (result.Error != null ? result.Error.Message : "transport error"));
                yield break;
            }

            var entries = result.Body.Get("entries") ?? result.Body;
            if (entries.Kind != JsonKind.Array || entries.Count == 0)
            {
                _comparer.Render(null);
                yield break;
            }

            var evaluationRunId = entries.Child(0)?.Str("id");
            if (string.IsNullOrEmpty(evaluationRunId)) yield break;

            var compareTask = api.GetAsync("/evaluations/runs/" + evaluationRunId + "/compare");
            while (!compareTask.IsCompleted) yield return null;

            var compareResult = compareTask.Result;
            _comparer.Render(compareResult.Ok && compareResult.Body != null
                ? EvaluationComparisonDto.FromJson(compareResult.Body)
                : null);
        }
    }
}
