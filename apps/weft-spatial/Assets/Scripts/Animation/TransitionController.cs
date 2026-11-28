using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using Weft.Core;

namespace Weft.Animation
{
    /// <summary>Handle to a running transition; cancellable and single-flight per target.</summary>
    public sealed class TransitionHandle
    {
        public bool Cancelled { get; private set; }
        public bool Completed { get; private set; }
        internal Action<float> OnUpdate;
        internal Action OnComplete;
        internal Coroutine Routine;

        public void Cancel()
        {
            if (Completed || Cancelled) return;
            Cancelled = true;
            if (Routine != null && CoroutineRunner.HasRunner) CoroutineRunner.Instance.StopCoroutine(Routine);
        }
    }

    /// <summary>
    /// Single-flight, cancellable transition controller. Only one transition
    /// drives a given target at a time; starting a new one cancels the old —
    /// this is what makes navigation transitions smooth and non-snapping under
    /// rapid mode changes. Reduced motion collapses all durations to 0.
    /// </summary>
    public static class TransitionController
    {
        private static readonly Dictionary<GameObject, TransitionHandle> Active =
            new Dictionary<GameObject, TransitionHandle>(32);

        public static bool HasActive(GameObject target)
        {
            return target != null && Active.ContainsKey(target);
        }

        /// <summary>
        /// Plays a 0→1 transition with an easing function. Returns a
        /// cancellable handle. One transition per target.
        /// </summary>
        public static TransitionHandle Play(GameObject target, Action<float> onUpdate,
            Func<float, float> easing, float durationSeconds, Action onComplete = null)
        {
            var handle = new TransitionHandle { OnUpdate = onUpdate, OnComplete = onComplete };

            if (target != null && Active.TryGetValue(target, out var existing))
            {
                existing.Cancelled = true;
                if (existing.Routine != null) CoroutineRunner.Instance.StopCoroutine(existing.Routine);
                Active.Remove(target);
            }

            if (MotionProfile.Intensity <= 0.01f || durationSeconds <= 0f)
            {
                // Reduced motion: jump to the final state honestly (no fake glide).
                onUpdate?.Invoke(1f);
                handle.Completed = true;
                onComplete?.Invoke();
                return handle;
            }

            if (target != null) Active[target] = handle;
            handle.Routine = CoroutineRunner.Instance.Run(Step(target, handle, easing ?? MicroAnimations.EaseStandard, durationSeconds));
            return handle;
        }

        private static IEnumerator Step(GameObject target, TransitionHandle handle, Func<float, float> easing, float duration)
        {
            float elapsed = 0f;
            while (elapsed < duration && !handle.Cancelled)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / duration);
                handle.OnUpdate?.Invoke(easing(t));
                yield return null;
            }

            if (!handle.Cancelled)
            {
                handle.OnUpdate?.Invoke(1f);
                handle.Completed = true;
                handle.OnComplete?.Invoke();
            }

            if (target != null) Active.Remove(target);
        }

        public static void Cancel(GameObject target)
        {
            if (target != null && Active.TryGetValue(target, out var handle))
            {
                handle.Cancel();
                Active.Remove(target);
            }
        }
    }
}
