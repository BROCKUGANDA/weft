using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Weft.Spatial.Loom;

namespace Weft.Tests
{
    /// <summary>
    /// Navigation must preserve the previous workspace state and restore it on
    /// return — with smooth transitions (positions converge, never snap).
    /// </summary>
    public sealed class SpatialNavigationStatePreservationTests
    {
        private SpatialNavigation _navigation;
        private Transform _pivot;
        private GameObject _host;

        [UnitySetUp]
        public IEnumerator SetUp()
        {
            _host = new GameObject("[NavHost]");
            var rig = _host.AddComponent<CameraRig>();
            _navigation = _host.AddComponent<SpatialNavigation>();
            _navigation.BindRig(rig);
            _pivot = rig.Pivot;
            yield return null;
        }

        [UnityTearDown]
        public IEnumerator TearDown()
        {
            Object.Destroy(_host);
            yield return null;
        }

        [UnityTest]
        public IEnumerator AgentMode_AndBack_RestoresTheGlobalPose()
        {
            // Give the rig a distinctive home pose; preservation means returning
            // to THIS pose, not to a re-framed default.
            var home = new Vector3(0.3f, 1.7f, 2.1f);
            _pivot.position = home;

            _navigation.NavigateTo(NavigationMode.Agent, "agt_x", "Agent X");
            // Mid-transition the rig must be BETWEEN poses (smooth, not snapped).
            yield return new WaitForSeconds(0.15f);
            float midDistance = Vector3.Distance(_pivot.position, home);
            Assert.Greater(midDistance, 0.02f, "transition should be in flight (smooth), not a snap");

            // Let it settle in Agent mode.
            yield return new WaitForSeconds(1.2f);

            _navigation.Back();
            yield return new WaitForSeconds(1.2f);

            Assert.AreEqual(NavigationMode.Global, _navigation.Current);
            var restored = _pivot.position;
            Assert.AreEqual(home.x, restored.x, 0.05f, "global snapshot pivot must be restored");
            Assert.AreEqual(home.y, restored.y, 0.05f);
            Assert.AreEqual(home.z, restored.z, 0.05f);
        }

        [UnityTest]
        public IEnumerator ModeChanges_PushBreadcrumbs()
        {
            int pushes = 0;
            _navigation.BreadcrumbPushed += crumb => pushes++;

            _navigation.NavigateTo(NavigationMode.Agent, "agt_x", "Agent X");
            yield return null;
            _navigation.NavigateTo(NavigationMode.Inspector, "agt_x", "Inspector");
            yield return null;

            Assert.AreEqual(2, pushes);
            Assert.AreEqual(2, _navigation.Trail.Count);
        }

        [UnityTest]
        public IEnumerator RapidModeChanges_RemainSingleFlight()
        {
            // Hammer the navigation; the transition controller must cancel the
            // in-flight move instead of stacking conflicting tweens.
            _navigation.NavigateTo(NavigationMode.Agent, "a", "a");
            yield return null;
            _navigation.NavigateTo(NavigationMode.Overview, null, "o");
            yield return null;
            _navigation.NavigateTo(NavigationMode.Timeline, null, "t");
            yield return new WaitForSeconds(1.2f);

            Assert.AreEqual(NavigationMode.Timeline, _navigation.Current);
            Assert.LessOrEqual(_navigation.Trail.Count, 12, "breadcrumb trail is bounded");
        }
    }
}
