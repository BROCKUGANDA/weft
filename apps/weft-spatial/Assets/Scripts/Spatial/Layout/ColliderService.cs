using System.Collections.Generic;
using UnityEngine;

namespace Weft.Spatial.Layout
{
    /// <summary>
    /// Panel collision avoidance: when two panels would overlap in the
    /// user's view, pushes them apart along the horizontal plane (never
    /// vertically into the user's gaze line). Deterministic pairwise resolution
    /// used by PanelManager and by the play-mode PanelCollisionTests.
    /// </summary>
    public static class ColliderService
    {
        public const float MinSeparation = 0.35f;

        public static void Resolve(IReadOnlyList<PanelManager> panels)
        {
            if (panels == null || panels.Count < 2) return;

            for (int iteration = 0; iteration < 4; iteration++)
            {
                bool moved = false;
                for (int i = 0; i < panels.Count; i++)
                {
                    for (int j = i + 1; j < panels.Count; j++)
                    {
                        moved |= ResolvePair(panels[i], panels[j]);
                    }
                }
                if (!moved) return;
            }
        }

        public static bool ResolvePair(PanelManager a, PanelManager b)
        {
            if (a == null || b == null || a == b) return false;
            if (!a.isActiveAndEnabled || !b.isActiveAndEnabled) return false;

            var positionA = a.transform.position;
            var positionB = b.transform.position;

            // Horizontal separation only: vertical panel stacking is a dock
            // feature, not an accident.
            var delta = positionB - positionA;
            delta.y = 0f;
            float distance = delta.magnitude;
            if (distance >= MinSeparation) return false;

            Vector2 pushDirection;
            if (distance < 1e-4f)
            {
                // Coincident: separate along a stable deterministic axis.
                pushDirection = new Vector2(1f, 0f);
            }
            else
            {
                var flat = new Vector2(delta.x, delta.z);
                pushDirection = flat / flat.magnitude;
            }

            float push = (MinSeparation - distance) * 0.5f + 0.01f;
            positionA -= new Vector3(pushDirection.x, 0f, pushDirection.y) * push;
            positionB += new Vector3(pushDirection.x, 0f, pushDirection.y) * push;
            a.transform.position = positionA;
            b.transform.position = positionB;
            return true;
        }
    }
}
