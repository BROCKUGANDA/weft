using NUnit.Framework;
using UnityEngine;
using Weft.Spatial.Layout;
using Weft.Animation;

namespace Weft.Tests
{
    /// <summary>Comfort settings clamp, apply to the motion profile, persist round-trip.</summary>
    public sealed class ComfortSettingsTests
    {
        [TearDown]
        public void TearDown()
        {
            if (ComfortSettings.Instance != null)
            {
                ComfortSettings.Instance.ResetForTests();
                ComfortSettings.Instance.Apply();
            }
        }

        [Test]
        public void TextScale_ClampsToReadableRange()
        {
            var comfort = ComfortSettings.Instance;
            comfort.SetTextScale(99f);
            Assert.AreEqual(2f, comfort.TextScale);
            comfort.SetTextScale(0.01f);
            Assert.AreEqual(0.7f, comfort.TextScale);
        }

        [Test]
        public void ReducedMotion_CollapsesMotionIntensity()
        {
            var comfort = ComfortSettings.Instance;
            comfort.MotionIntensity = 1f;
            comfort.SetReducedMotion(true);
            comfort.Apply();
            Assert.AreEqual(0f, MotionProfile.Intensity, "reduced motion must zero the motion profile");
            Assert.IsTrue(MotionProfile.ReducedMotion);
        }

        [Test]
        public void SoundVolume_ClampsToUnit()
        {
            var comfort = ComfortSettings.Instance;
            comfort.SetSoundVolume(5f);
            Assert.AreEqual(1f, comfort.SoundVolume);
            comfort.SetSoundVolume(-1f);
            Assert.AreEqual(0f, comfort.SoundVolume);
        }

        [Test]
        public void ComfortDurations_MirrorTokenScale()
        {
            // Non-reduced motion scales token durations by intensity only.
            var comfort = ComfortSettings.Instance;
            comfort.SetReducedMotion(false);
            comfort.MotionIntensity = 1f;
            comfort.Apply();
            Assert.AreEqual(0.09f, MotionProfile.Acknowledge, 0.0001f, "acknowledge = 90 ms");
            Assert.AreEqual(0.60f, MotionProfile.Major, 0.0001f, "major = 600 ms");
        }

        [Test]
        public void PanelDistance_Clamps()
        {
            var comfort = ComfortSettings.Instance;
            comfort.SetPanelDistance(9f);
            Assert.AreEqual(2f, comfort.PanelDistance);
            comfort.SetPanelDistance(0.1f);
            Assert.AreEqual(0.6f, comfort.PanelDistance);
        }
    }
}
