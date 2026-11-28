using System;
using UnityEngine;
using Weft.Core;

namespace Weft.UI
{
    /// <summary>
    /// Loading sequence for environment-level loads: named stages with honest
    /// state reporting (mirrors boot reporting at smaller scope). Failed loads
    /// hand over to ErrorScreen with a diagnostic reference.
    /// </summary>
    public sealed class LoadingSequence : MonoBehaviour
    {
        private GameObject _root;
        private TMPro.TextMeshProUGUI _stageText;
        private ProgressRing _ring;

        public static LoadingSequence Show(string headline)
        {
            var host = new GameObject("WeftLoading");
            var sequence = host.AddComponent<LoadingSequence>();
            sequence.Build(headline);
            return sequence;
        }

        private void Build(string headline)
        {
            _root = new GameObject("LoadingRoot");
            _root.transform.SetParent(transform, false);
            var canvas = UiFactory.Canvas(_root, 0.5f, 0.3f, 80);
            canvas.worldCamera = Camera.main;
            var canvasRect = (RectTransform)canvas.transform;

            UiFactory.Backing(canvas.transform, "LoadingBacking", Vector2.zero, canvasRect.sizeDelta,
                ThemeManager.Instance.PanelMaterial);
            UiFactory.Label(canvas.transform, "LoadingTitle", headline, "heading-2",
                Vector2.zero, new Vector2(canvasRect.sizeDelta.x, 34f), TextAnchor.MiddleCenter);
            _stageText = UiFactory.Label(canvas.transform, "LoadingStage", "Preparing…", "body-small",
                new Vector2(0f, -30f), new Vector2(canvasRect.sizeDelta.x, 24f), TextAnchor.MiddleCenter);

            var camera = Camera.main;
            if (camera != null)
            {
                _root.transform.position = camera.transform.position + camera.transform.forward * 1.0f;
                _root.transform.rotation = Quaternion.LookRotation(camera.transform.forward, Vector3.up);
            }

            _ring = ProgressRing.Create(_root.transform, "LoadingRing", 0.08f);
            if (_ring != null)
            {
                _ring.transform.localPosition = new Vector3(0f, -0.09f, 0f);
            }
        }

        public void SetStage(string label)
        {
            if (_stageText != null) _stageText.SetText(label ?? string.Empty);
        }

        public void Complete()
        {
            if (_root != null) Destroy(_root);
            Destroy(this);
        }

        /// <summary>Wraps a coroutine; failure hands over to ErrorScreen.</summary>
        public static System.Collections.IEnumerator Track(string headline, IEnumerator work, string diagnosticRef)
        {
            var loader = Show(headline);
            bool failed = false;
            string failureMessage = null;
            try
            {
                while (work.MoveNext())
                {
                    yield return work.Current;
                }
            }
            catch (Exception ex)
            {
                failed = true;
                failureMessage = ex.Message;
            }
            loader.Complete();
            if (failed)
            {
                ErrorScreen.Show(diagnosticRef, failureMessage ?? "Unknown failure", retry: null);
            }
        }
    }
}
