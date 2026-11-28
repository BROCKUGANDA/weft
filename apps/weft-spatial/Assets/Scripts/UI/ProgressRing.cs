using UnityEngine;
using Weft.Animation;

namespace Weft.UI
{
    /// <summary>
    /// Indeterminate progress ring — used ONLY where the platform reports real
    /// stage progress is unknown (e.g. connecting). Determinate progress uses
    /// stages, never invented percentages (repo rule 6).
    /// </summary>
    public sealed class ProgressRing : MonoBehaviour
    {
        [SerializeField] private int segments = 24;

        private Transform[] _ticks;
        private float _phase;

        public static ProgressRing Create(Transform parent, string name, float radiusMeters)
        {
            var host = new GameObject(name);
            host.transform.SetParent(parent, false);
            var ring = host.AddComponent<ProgressRing>();
            ring.Build(radiusMeters);
            return ring;
        }

        private void Build(float radius)
        {
            _ticks = new Transform[segments];
            for (int i = 0; i < segments; i++)
            {
                var tick = GameObject.CreatePrimitive(PrimitiveType.Cube);
                Destroy(tick.GetComponent<Collider>());
                tick.transform.SetParent(transform, false);
                float angle = i / (float)segments * Mathf.PI * 2f;
                tick.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, Mathf.Sin(angle) * radius, 0f);
                tick.transform.localScale = new Vector3(0.012f, 0.012f, 0.012f);
                tick.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.FiberLight);
                _ticks[i] = tick.transform;
            }
        }

        private void Update()
        {
            if (MotionProfile.Intensity <= 0.01f) return;
            _phase += Time.deltaTime * 2.5f;
            for (int i = 0; i < _ticks.Length; i++)
            {
                if (_ticks[i] == null) continue;
                float wave = 0.5f + 0.5f * Mathf.Sin(_phase - i * 0.5f);
                var scale = 0.008f + 0.012f * wave;
                _ticks[i].localScale = new Vector3(scale, scale, scale);
            }
        }

        private void OnDisable()
        {
            // Static ring when reduced motion: equal ticks.
            if (!MotionProfile.ReducedMotion || _ticks == null) return;
            for (int i = 0; i < _ticks.Length; i++)
            {
                if (_ticks[i] != null) _ticks[i].localScale = new Vector3(0.012f, 0.012f, 0.012f);
            }
        }
    }
}
