using System;
using System.Collections;
using UnityEngine;
using Weft.Core;
using Weft.Data;
using Weft.Spatial.Loom;
using Weft.UI;

namespace Weft.Spatial.Foundry
{
    /// <summary>
    /// The Foundry: agent authoring environment. Rings of agent cores arranged
    /// by role; selecting a core opens the inspector with the agent's real
    /// server data.
    /// </summary>
    public sealed class FoundryEnvironment : MonoBehaviour
    {
        private readonly System.Collections.Generic.List<AgentCoreObject> _cores =
            new System.Collections.Generic.List<AgentCoreObject>(16);

        private AgentInspectorPanel _inspector;

        private void Start()
        {
            _inspector = gameObject.GetComponent<AgentInspectorPanel>() ?? gameObject.AddComponent<AgentInspectorPanel>();
            StartCoroutine(LoadAgents());
        }

        private IEnumerator LoadAgents()
        {
            var loader = LoadingSequence.Show("Preparing agent cores");

            if (ServiceLocator.TryGet<Config>(out var config) && config.DemoMode)
            {
                loader.Complete();
                BuildDemoRing();
                yield break;
            }

            if (!ServiceLocator.TryGet<ApiClient>(out var api))
            {
                loader.Complete();
                EmptyState.ShowIn(null, "No data source configured.");
                yield break;
            }

            var task = api.GetAsync("/agents");
            while (!task.IsCompleted) yield return null;

            loader.Complete();

            var result = task.Result;
            if (!result.Ok || result.Body == null)
            {
                ErrorScreen.Show("WEFT-AGENT-002/" + (result.Error != null ? result.Error.Code : "transport"),
                    result.Error != null ? result.Error.Message : "Agent list unavailable", null);
                yield break;
            }

            var entries = result.Body.Get("entries") ?? result.Body;
            if (entries.Kind != JsonKind.Array || entries.Count == 0)
            {
                EmptyState.ShowIn(null, "No agents exist yet. Create one in the web studio or via the API.");
                yield break;
            }

            BuildRing(entries);
        }

        private void BuildRing(JsonNode entries)
        {
            var tokens = Weft.Materials.DesignTokenImporter.GetOrFallback();
            int count = Mathf.Min(entries.Count, 12);
            var positions = WorkspaceLayout.LayoutRing(count, tokens.WorkspaceRadiusM * 0.5f, 1.5f);
            for (int i = 0; i < count; i++)
            {
                var agent = AgentDto.FromJson(entries.Child(i));
                if (agent == null) continue;
                var core = AgentCoreObject.Create(transform, agent, positions[i]);
                core.BindInspector(_inspector);
                _cores.Add(core);
            }
        }

        private void BuildDemoRing()
        {
            // Demo mode is labelled; the agents come from the bundled mission.
            var demo = new AgentDto { id = "agt_demo_research", name = "Signal Researcher (demo)", roleTemplate = "research", lifecycleState = "published" };
            var demo2 = new AgentDto { id = "agt_demo_analysis", name = "Impact Analyst (demo)", roleTemplate = "analysis", lifecycleState = "published" };
            var tokens = Weft.Materials.DesignTokenImporter.GetOrFallback();
            var positions = WorkspaceLayout.LayoutRing(2, tokens.WorkspaceRadiusM * 0.5f, 1.5f);
            var coreA = AgentCoreObject.Create(transform, demo, positions[0]);
            var coreB = AgentCoreObject.Create(transform, demo2, positions[1]);
            coreA.BindInspector(_inspector);
            coreB.BindInspector(_inspector);
            _cores.Add(coreA);
            _cores.Add(coreB);
        }
    }
}
