using System;
using UnityEngine;
using Weft.Animation;

namespace Weft.Spatial.Loom
{
    /// <summary>Navigation modes with preserved state and breadcrumbs.</summary>
    public enum NavigationMode
    {
        Global,     // whole workspace
        Local,      // focused cluster
        Agent,      // single agent core
        Group,      // agent group
        Overview,   // mission summary
        Timeline,   // trace timeline strip
        Replay,     // replay chamber
        Evaluation, // arena comparison
        Inspector   // inspector panel focus
    }

    /// <summary>One breadcrumb entry: where the user navigated, to what.</summary>
    public readonly struct Breadcrumb
    {
        public readonly NavigationMode Mode;
        public readonly string FocusId;
        public readonly string Label;
        public readonly DateTime At;

        public Breadcrumb(NavigationMode mode, string focusId, string label)
        {
            Mode = mode;
            FocusId = focusId ?? string.Empty;
            Label = label ?? string.Empty;
            At = DateTime.UtcNow;
        }
    }

    /// <summary>Saved per-mode workspace state so returning never re-frames from zero.</summary>
    public sealed class ModeSnapshot
    {
        public Vector3 PivotPosition;
        public Quaternion PivotRotation;
        public float Zoom;
        public string FocusId;
    }

    /// <summary>
    /// Spatial navigation controller. Mode changes snapshot the previous mode,
    /// transition the rig smoothly (cancellable), and always expose a Back
    /// action through the breadcrumb trail. No camera snaps, ever.
    /// </summary>
    public sealed class SpatialNavigation : MonoBehaviour
    {
        private const float TransitionSeconds = 0.6f;

        private readonly Dictionary<NavigationMode, ModeSnapshot> _snapshots =
            new Dictionary<NavigationMode, ModeSnapshot>((int)(NavigationMode.Inspector + 1));

        private readonly List<Breadcrumb> _trail = new List<Breadcrumb>(16);

        [SerializeField] private Transform rigPivot;

        public NavigationMode Current { get; private set; } = NavigationMode.Global;
        public string FocusId { get; private set; } = string.Empty;

        public event Action<NavigationMode, NavigationMode> ModeChanged;
        public event Action<Breadcrumb> BreadcrumbPushed;

        public IReadOnlyList<Breadcrumb> Trail => _trail;

        private static readonly NavigationMode[] CycleOrder =
        {
            NavigationMode.Global, NavigationMode.Local, NavigationMode.Agent, NavigationMode.Group,
            NavigationMode.Overview, NavigationMode.Timeline, NavigationMode.Replay,
            NavigationMode.Evaluation, NavigationMode.Inspector
        };

        private void Update()
        {
            // Desktop fallback for the breadcrumb-return affordance (controller
            // equivalent: hold Y; the breadcrumb panel also exposes Back).
            if (Input.GetKeyDown(KeyCode.Escape)) Back();

            // Tab cycles the navigation modes (controller: thumbstick push).
            if (Input.GetKeyDown(KeyCode.Tab))
            {
                int current = System.Array.IndexOf(CycleOrder, Current);
                int next = (current + 1) % CycleOrder.Length;
                var target = CycleOrder[next];
                NavigateTo(target, FocusId, target.ToString());
            }
        }

        public void BindRig(CameraRig rig)
        {
            if (rig != null) rigPivot = rig.Pivot;
        }

        public void NavigateTo(NavigationMode mode, string focusId, string label)
        {
            if (mode == Current && string.Equals(focusId, FocusId, StringComparison.Ordinal)) return;

            var previous = Current;
            SnapshotCurrent();
            Current = mode;
            FocusId = focusId ?? string.Empty;

            var target = _snapshots.TryGetValue(mode, out var saved) ? saved : DefaultSnapshot(mode, focusId);

            // Smooth, cancellable rig transition — rapid mode changes never snap.
            if (rigPivot != null)
            {
                var fromPosition = rigPivot.position;
                var fromRotation = rigPivot.rotation;
                TransitionController.Play(rigPivot.gameObject, t =>
                {
                    rigPivot.position = Vector3.LerpUnclamped(fromPosition, target.PivotPosition, t);
                    rigPivot.rotation = Quaternion.SlerpUnclamped(fromRotation, target.PivotRotation, t);
                }, MicroAnimations.EaseStandard, MotionProfile.ReducedMotion ? 0f : TransitionSeconds);
            }

            PushBreadcrumb(new Breadcrumb(mode, focusId, label));
            var handler = ModeChanged;
            if (handler != null) handler(previous, mode);
        }

        /// <summary>Return action — always available, walks the breadcrumb back.</summary>
        public void Back()
        {
            if (_trail.Count < 2)
            {
                // Already near the root: the Global snapshot is the home state.
                _trail.Clear();
                SnapshotCurrent();
                Current = NavigationMode.Global;
                FocusId = string.Empty;
                var home = DefaultSnapshot(NavigationMode.Global, null);
                if (rigPivot != null)
                {
                    var fromPosition = rigPivot.position;
                    var fromRotation = rigPivot.rotation;
                    TransitionController.Play(rigPivot.gameObject, t =>
                    {
                        rigPivot.position = Vector3.LerpUnclamped(fromPosition, home.PivotPosition, t);
                        rigPivot.rotation = Quaternion.SlerpUnclamped(fromRotation, home.PivotRotation, t);
                    }, MicroAnimations.EaseStandard, MotionProfile.ReducedMotion ? 0f : TransitionSeconds);
                }
                var handler = ModeChanged;
                if (handler != null) handler(NavigationMode.Global, NavigationMode.Global);
                return;
            }

            // Drop the current entry, then move to the previous one without
            // pushing a new breadcrumb.
            _trail.RemoveAt(_trail.Count - 1);
            var previous = _trail[_trail.Count - 1];
            _trail.RemoveAt(_trail.Count - 1);

            var leaving = Current;
            SnapshotCurrent();
            Current = previous.Mode;
            FocusId = previous.FocusId;
            var target = _snapshots.TryGetValue(previous.Mode, out var saved) ? saved : DefaultSnapshot(previous.Mode, previous.FocusId);
            if (rigPivot != null)
            {
                var fromPosition = rigPivot.position;
                var fromRotation = rigPivot.rotation;
                TransitionController.Play(rigPivot.gameObject, t =>
                {
                    rigPivot.position = Vector3.LerpUnclamped(fromPosition, target.PivotPosition, t);
                    rigPivot.rotation = Quaternion.SlerpUnclamped(fromRotation, target.PivotRotation, t);
                }, MicroAnimations.EaseStandard, MotionProfile.ReducedMotion ? 0f : TransitionSeconds);
            }
            _trail.Add(previous);
            var changed = ModeChanged;
            if (changed != null) changed(leaving, previous.Mode);
        }

        private void SnapshotCurrent()
        {
            var snapshot = _snapshots.TryGetValue(Current, out var existing) ? existing : new ModeSnapshot();
            if (rigPivot != null)
            {
                snapshot.PivotPosition = rigPivot.position;
                snapshot.PivotRotation = rigPivot.rotation;
            }
            snapshot.FocusId = FocusId;
            _snapshots[Current] = snapshot;
        }

        private ModeSnapshot DefaultSnapshot(NavigationMode mode, string focusId)
        {
            var snapshot = new ModeSnapshot
            {
                PivotPosition = rigPivot != null ? rigPivot.position : Vector3.zero,
                PivotRotation = rigPivot != null ? rigPivot.rotation : Quaternion.identity,
                Zoom = 1f,
                FocusId = focusId ?? string.Empty
            };
            switch (mode)
            {
                case NavigationMode.Global:
                case NavigationMode.Overview:
                    snapshot.PivotPosition = new Vector3(0f, 1.6f, 2.2f);
                    snapshot.PivotRotation = Quaternion.identity;
                    break;
                case NavigationMode.Local:
                case NavigationMode.Group:
                case NavigationMode.Agent:
                case NavigationMode.Inspector:
                    snapshot.PivotPosition = new Vector3(0f, 1.5f, 1.4f);
                    break;
                case NavigationMode.Timeline:
                    snapshot.PivotPosition = new Vector3(0f, 1.4f, 1.1f);
                    break;
            }
            return snapshot;
        }

        private void PushBreadcrumb(Breadcrumb crumb)
        {
            _trail.Add(crumb);
            if (_trail.Count > 12) _trail.RemoveAt(0);
            var handler = BreadcrumbPushed;
            if (handler != null) handler(crumb);
        }
    }
}
