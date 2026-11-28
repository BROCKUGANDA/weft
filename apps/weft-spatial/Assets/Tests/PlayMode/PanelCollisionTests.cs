using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Weft.Spatial.Layout;
using Weft.UI;

namespace Weft.Tests
{
    /// <summary>Panel collision avoidance: overlapping panels get separated.</summary>
    public sealed class PanelCollisionTests
    {
        [UnityTest]
        public IEnumerator CoincidentPanels_AreSeparated()
        {
            var a = new GameObject("PanelA", typeof(RectTransform)).AddComponent<PanelManager>();
            var b = new GameObject("PanelB", typeof(RectTransform)).AddComponent<PanelManager>();
            a.transform.position = Vector3.zero;
            b.transform.position = Vector3.zero;

            try
            {
                bool moved = ColliderService.ResolvePair(a, b);
                Assert.IsTrue(moved, "coincident panels must be pushed apart");

                var delta = b.transform.position - a.transform.position;
                delta.y = 0f;
                Assert.GreaterOrEqual(delta.magnitude, ColliderService.MinSeparation - 0.05f,
                    "panels must end at least MinSeparation apart horizontally");
            }
            finally
            {
                Object.Destroy(a.gameObject);
                Object.Destroy(b.gameObject);
            }
            yield return null;
        }

        [UnityTest]
        public IEnumerator ComfortablySpacedPanels_AreLeftAlone()
        {
            var a = new GameObject("PanelA", typeof(RectTransform)).AddComponent<PanelManager>();
            var b = new GameObject("PanelB", typeof(RectTransform)).AddComponent<PanelManager>();
            a.transform.position = new Vector3(0f, 1f, 0f);
            b.transform.position = new Vector3(1f, 1f, 0f); // > MinSeparation

            try
            {
                bool moved = ColliderService.ResolvePair(a, b);
                Assert.IsFalse(moved, "well-separated panels must not be nudged");
            }
            finally
            {
                Object.Destroy(a.gameObject);
                Object.Destroy(b.gameObject);
            }
            yield return null;
        }

        [UnityTest]
        public IEnumerator ResolveAll_IsStableUnderIteration()
        {
            var panels = new System.Collections.Generic.List<PanelManager>(4);
            for (int i = 0; i < 4; i++)
            {
                var panel = new GameObject("Panel" + i, typeof(RectTransform)).AddComponent<PanelManager>();
                panel.transform.position = Vector3.zero; // all coincident
                panels.Add(panel);
            }

            try
            {
                ColliderService.Resolve(panels);
                float worst = 0f;
                for (int i = 0; i < panels.Count; i++)
                {
                    for (int j = i + 1; j < panels.Count; j++)
                    {
                        var delta = panels[j].transform.position - panels[i].transform.position;
                        delta.y = 0f;
                        if (delta.magnitude > worst) worst = delta.magnitude;
                        Assert.Greater(delta.magnitude, 0.01f, "no two panels may remain coincident");
                    }
                }
            }
            finally
            {
                for (int i = 0; i < panels.Count; i++)
                {
                    if (panels[i] != null) Object.Destroy(panels[i].gameObject);
                }
            }
            yield return null;
        }
    }
}
