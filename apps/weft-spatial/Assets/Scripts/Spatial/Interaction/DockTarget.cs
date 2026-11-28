using System;
using UnityEngine;

namespace Weft.Spatial.Interaction
{
    /// <summary>
    /// A drop zone that accepts a dragged panel or object and snaps it into a
    /// slot. Used for panel docks and the Trace Explorer drop targets.
    /// </summary>
    public sealed class DockTarget : MonoBehaviour
    {
        public event Action<GameObject> Dropped;

        [SerializeField] private string acceptedTag = "WeftPanel";
        [SerializeField] private Transform slotAnchor;

        public GameObject Occupant { get; private set; }

        public bool Accept(GameObject dropped)
        {
            if (dropped == null || Occupant != null) return false;
            if (!dropped.CompareTag(acceptedTag) && !acceptedTag.Equals("any", StringComparison.Ordinal)) return false;

            Occupant = dropped;
            var anchor = slotAnchor != null ? slotAnchor : transform;
            dropped.transform.SetPositionAndRotation(anchor.position, anchor.rotation);
            var handler = Dropped;
            if (handler != null) handler(dropped);
            return true;
        }

        public void Vacate()
        {
            Occupant = null;
        }
    }
}
