using UnityEngine;

namespace Weft.Animation
{
    /// <summary>
    /// Easing curves matching tokens.motion.easing (cubic-beziers approximated
    /// analytically) plus tiny property helpers. No per-frame allocation.
    /// </summary>
    public static class MicroAnimations
    {
        public static float EaseStandard(float t)
        {
            // cubic-bezier(0.2, 0, 0, 1)
            return EaseBezier(t, 0.2f, 0f, 0f, 1f);
        }

        public static float EaseDecelerate(float t)
        {
            // cubic-bezier(0, 0, 0.2, 1)
            return EaseBezier(t, 0f, 0f, 0.2f, 1f);
        }

        public static float EaseAccelerate(float t)
        {
            // cubic-bezier(0.4, 0, 1, 1)
            return EaseBezier(t, 0.4f, 0f, 1f, 1f);
        }

        public static float EaseSpring(float t)
        {
            // cubic-bezier(0.34, 1.4, 0.64, 1) — overshooting
            return EaseBezier(t, 0.34f, 1.4f, 0.64f, 1f);
        }

        /// <summary>Cubic-bezier solve by bisection — monotonic x for our curves, deterministic cost.</summary>
        public static float EaseBezier(float t, float x1, float y1, float x2, float y2)
        {
            t = Mathf.Clamp01(t);
            if (t <= 0f) return 0f;
            if (t >= 1f) return 1f;

            float lo = 0f, hi = 1f, u = t;
            for (int i = 0; i < 14; i++)
            {
                float sampleX = 3f * x1 * u * (1 - u) * (1 - u) + 3f * x2 * u * u * (1 - u) + u * u * u;
                if (sampleX < t) lo = u; else hi = u;
                u = (lo + hi) * 0.5f;
            }
            float y = 3f * y1 * u * (1 - u) * (1 - u) + 3f * y2 * u * u * (1 - u) + u * u * u;
            return Mathf.Clamp01(y);
        }

        public static Color LerpColor(Color from, Color to, float t)
        {
            return new Color(
                Mathf.LerpUnclamped(from.r, to.r, t),
                Mathf.LerpUnclamped(from.g, to.g, t),
                Mathf.LerpUnclamped(from.b, to.b, t),
                Mathf.LerpUnclamped(from.a, to.a, t));
        }

        public static Vector3 LerpPosition(Vector3 from, Vector3 to, float t)
        {
            return Vector3.LerpUnclamped(from, to, t);
        }

        public static float DampedApproach(float current, float target, float speed, float dt)
        {
            return Mathf.Lerp(current, target, 1f - Mathf.Exp(-speed * dt));
        }
    }
}
