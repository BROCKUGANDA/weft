using UnityEngine;
using UnityEngine.UI;
using Weft.Animation;

namespace Weft.UI
{
    /// <summary>
    /// Skeleton loader: honest "loading" affordance with shape shimmer (no fake
    /// progress). Shows the STRUCTURE of incoming content; disappears the
    /// moment real data lands.
    /// </summary>
    public sealed class SkeletonLoader : MonoBehaviour
    {
        private RectTransform[] _bones;
        private float _phase;

        public static SkeletonLoader ShowIn(RectTransform parent, int rows)
        {
            ClearIn(parent);

            var host = new GameObject("SkeletonLoader", typeof(RectTransform));
            host.transform.SetParent(parent, false);
            var rect = (RectTransform)host.transform;
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            var loader = host.AddComponent<SkeletonLoader>();

            loader._bones = new RectTransform[rows];
            for (int i = 0; i < rows; i++)
            {
                var bone = UiFactory.Backing(host.transform, "bone" + i, new Vector2(0f, -34f * i),
                    new Vector2(480f - (i % 3) * 60f, 22f), ThemeManager.Instance.PanelMaterial);
                loader._bones[i] = (RectTransform)bone.transform;
            }
            return loader;
        }

        public static void ClearIn(RectTransform parent)
        {
            var existing = parent.GetComponentInChildren<SkeletonLoader>();
            if (existing != null) Destroy(existing.gameObject);
        }

        private void Update()
        {
            // Reduced motion: static bones, no shimmer.
            if (MotionProfile.Intensity <= 0.01f || _bones == null) return;
            _phase += Time.deltaTime * 2f;
            for (int i = 0; i < _bones.Length; i++)
            {
                if (_bones[i] == null) continue;
                var image = _bones[i].GetComponent<Image>();
                if (image == null) continue;
                float wave = 0.5f + 0.5f * Mathf.Sin(_phase - i * 0.7f);
                var theme = ThemeManager.Instance.Active;
                if (theme != null)
                {
                    image.color = Color.Lerp(theme.surface, theme.border, wave * 0.6f);
                }
            }
        }
    }
}
