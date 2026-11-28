using NUnit.Framework;
using UnityEngine;
using Weft.Animation;

namespace Weft.Tests
{
    /// <summary>TransitionController semantics: single-flight, cancellation, reduced motion.</summary>
    public sealed class TransitionControllerTests
    {
        [TearDown]
        public void RestoreMotion()
        {
            MotionProfile.ReducedMotion = false;
            MotionProfile.Intensity = 1f;
        }

        [Test]
        public void ReducedMotion_CompletesImmediatelyAtOne()
        {
            MotionProfile.ReducedMotion = true;

            float lastValue = 0f;
            var handle = TransitionController.Play(null, t => lastValue = t, null, 10f);

            Assert.IsTrue(handle.Completed, "reduced motion must jump to completion (no fake glide)");
            Assert.AreEqual(1f, lastValue, 0.0001f);
        }

        [Test]
        public void NewTransitionOnSameTarget_CancelsThePrevious()
        {
            var target = new GameObject("TransitionTarget");
            try
            {
                var first = TransitionController.Play(target, t => { }, null, 10f);
                var second = TransitionController.Play(target, t => { }, null, 10f);

                Assert.IsTrue(first.Cancelled, "the earlier transition must be cancelled (single-flight)");
                Assert.IsFalse(second.Cancelled);
            }
            finally
            {
                Object.DestroyImmediate(target);
            }
        }

        [Test]
        public void Cancel_StopsTheTransition()
        {
            var target = new GameObject("TransitionTarget");
            try
            {
                var handle = TransitionController.Play(target, t => { }, null, 10f);
                handle.Cancel();
                Assert.IsTrue(handle.Cancelled);
                TransitionController.Cancel(target); // idempotent
            }
            finally
            {
                Object.DestroyImmediate(target);
            }
        }

        [Test]
        public void Easings_StaysInUnitInterval()
        {
            float[][] curves =
            {
                new[] { 0.2f, 0f, 0f, 1f },
                new[] { 0f, 0f, 0.2f, 1f },
                new[] { 0.4f, 0f, 1f, 1f },
                new[] { 0.34f, 1.4f, 0.64f, 1f }
            };
            foreach (var c in curves)
            {
                for (int i = 0; i <= 100; i++)
                {
                    float t = i / 100f;
                    float value = MicroAnimations.EaseBezier(t, c[0], c[1], c[2], c[3]);
                    Assert.GreaterOrEqual(value, 0f, "easing below 0 at t=" + t);
                    Assert.LessOrEqual(value, 1f, "easing above 1 at t=" + t);
                }
                Assert.AreEqual(0f, MicroAnimations.EaseBezier(0f, c[0], c[1], c[2], c[3]));
                Assert.AreEqual(1f, MicroAnimations.EaseBezier(1f, c[0], c[1], c[2], c[3]));
            }
        }
    }
}
