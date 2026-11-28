using System;
using System.Collections.Generic;
using UnityEngine;
using Weft.Animation;

namespace Weft.Spatial.Layout
{
    /// <summary>
    /// A named dock position panels can be pinned to (left rail, right rail,
    /// world anchor). Docks hold the workspace layout; PanelManager routes.
    /// </summary>
    public sealed class PanelDock : MonoBehaviour
    {
        [SerializeField] private string dockId = "dock";
        [SerializeField] private float capacity = 3f;

        private readonly List<PanelManager> _docked = new List<PanelManager>(4);

        public string DockId => dockId;
        public int Occupancy => _docked.Count;
        public bool HasCapacity => _docked.Count < capacity;

        public event Action<PanelManager> PanelDocked;
        public event Action<PanelManager> PanelUndocked;

        public bool TryDock(PanelManager panel)
        {
            if (panel == null || !HasCapacity) return false;
            if (_docked.Contains(panel)) return true;
            _docked.Add(panel);
            panel.CurrentDock = this;

            // Smooth, cancellable move to the dock slot — no camera snaps.
            var target = NextSlotPosition();
            TransitionController.Play(gameObject, t =>
            {
                if (panel != null)
                {
                    panel.transform.position = Vector3.Lerp(panel.transform.position, target, t * 0.3f + 0.02f);
                }
            }, MicroAnimations.EaseStandard, MotionProfile.ObjectPlace);

            var handler = PanelDocked;
            if (handler != null) handler(panel);
            return true;
        }

        public void Undock(PanelManager panel)
        {
            if (panel == null) return;
            if (_docked.Remove(panel))
            {
                panel.CurrentDock = null;
                var handler = PanelUndocked;
                if (handler != null) handler(panel);
            }
        }

        private Vector3 NextSlotPosition()
        {
            var basePosition = transform.position;
            if (_docked.Count == 0) return basePosition;
            var offset = transform.up * (-0.45f * _docked.Count);
            return basePosition + offset;
        }
    }
}
