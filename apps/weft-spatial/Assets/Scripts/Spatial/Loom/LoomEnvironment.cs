using System;
using System.Collections;
using UnityEngine;
using Weft.Animation;
using Weft.Core;
using Weft.Data;
using Weft.Domain;
using Weft.Materials;

namespace Weft.Spatial.Loom
{
    /// <summary>
    /// The Loom: mission workspace. Materializes the workflow graph as a weave
    /// of node objects and filaments; validates locally; hosts the navigation
    /// rig and breadcrumbs. Graph data comes from the API (or the labelled
    /// StreamingAssets demo) — never invented.
    /// </summary>
    public sealed class LoomEnvironment : MonoBehaviour
    {
        private GraphModel _graph;
        private readonly System.Collections.Generic.Dictionary<string, GameObject> _nodeObjects =
            new System.Collections.Generic.Dictionary<string, GameObject>(32, StringComparer.Ordinal);
        private CameraRig _rig;
        private SpatialNavigation _navigation;

        public bool GraphLoaded { get; private set; }

        public event Action<ValidationReportDto> ValidationComplete;

        private void OnEnable()
        {
            AppState.Instance.EventReceived += OnEvent;
        }

        private void OnDisable()
        {
            AppState.Instance.EventReceived -= OnEvent;
        }

        public void BuildFromGraph(WorkflowGraphDto graph)
        {
            ClearNodes();
            _graph = new GraphModel(graph);
            LayoutGraph();
            GraphLoaded = true;

            var report = GraphValidation.Validate(graph);
            var handler = ValidationComplete;
            if (handler != null) handler(report);
        }

        private void LayoutGraph()
        {
            var tokens = DesignTokenImporter.GetOrFallback();
            int count = 0;
            var nodes = new System.Collections.Generic.List<WorkflowNodeDto>(_graph.NodeCount);
            foreach (var node in _graph.Nodes)
            {
                nodes.Add(node);
                count++;
            }

            // Prefer authored positions when the graph supplies them.
            bool authored = false;
            for (int i = 0; i < nodes.Count; i++)
            {
                if (nodes[i].posX != 0f || nodes[i].posY != 0f || nodes[i].posZ != 0f) { authored = true; break; }
            }

            Vector3[] layout = authored ? null : WorkspaceLayout.LayoutDepthRows(count, tokens.NodeSpacingM, tokens.WorkspaceRadiusM);

            for (int i = 0; i < nodes.Count; i++)
            {
                var node = nodes[i];
                var position = authored
                    ? new Vector3(node.posX * 0.4f, node.posY * 0.4f + 1.5f, node.posZ * 0.4f)
                    : layout[i];

                var nodeObject = CreateNodeVisual(node, position);
                _nodeObjects[node.id] = nodeObject;
            }

            MacroTransitions.Play(WeftMacro.WeaveAssembly, t =>
            {
                foreach (var pair in _nodeObjects)
                {
                    if (pair.Value == null) continue;
                    var baseScale = Vector3.one * 0.25f;
                    pair.Value.transform.localScale = baseScale * (0.2f + 0.8f * t);
                }
            });
        }

        private GameObject CreateNodeVisual(WorkflowNodeDto node, Vector3 position)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = "node:" + node.id;
            UiFactory.SetLayerSafe(go, "WeftNode");
            go.transform.SetParent(transform, false);
            go.transform.localPosition = position;
            go.transform.localScale = new Vector3(0.25f, 0.25f, 0.25f);

            var renderer = go.GetComponent<Renderer>();
            renderer.sharedMaterial = NodeMaterial(node.kind);

            var selectable = go.AddComponent<Interaction.PinchSelectable>();
            var tooltip = go.AddComponent<Interaction.SpatialTooltip>();
            tooltip.TooltipTitle = node.name;
            tooltip.TooltipBody = NodeKinds.ToWire(node.kind) + (string.IsNullOrEmpty(node.executionLevel) ? "" : " · " + node.executionLevel);
            selectable.Caption = tooltip.TooltipBody;
            return go;
        }

        private static Material NodeMaterial(WorkflowNodeKind kind)
        {
            switch (kind)
            {
                case WorkflowNodeKind.ApprovalGate:
                case WorkflowNodeKind.VerificationGate:
                    return MaterialLibrary.Instance.Get(WeftMaterial.SmokedCrystal);
                case WorkflowNodeKind.Agent:
                    return MaterialLibrary.Instance.Get(WeftMaterial.CeramicPearl);
                default:
                    return MaterialLibrary.Instance.Get(WeftMaterial.ObsidianGlass);
            }
        }

        /// <summary>Trace Explorer: highlight the spatial object for an event's node.</summary>
        public bool TryHighlightNode(string nodeId, out GameObject highlighted)
        {
            highlighted = null;
            return nodeId != null && _nodeObjects.TryGetValue(nodeId, out highlighted) && highlighted != null;
        }

        private void ClearNodes()
        {
            foreach (var pair in _nodeObjects)
            {
                if (pair.Value != null) Destroy(pair.Value);
            }
            _nodeObjects.Clear();
        }

        private void OnEvent(EventEnvelopeDto envelope)
        {
            // Loom reacts to node/edge events by nudging the corresponding
            // object — driven by real envelopes only.
            if (envelope.type == "node.entered" || envelope.type == "node.exited")
            {
                if (envelope.nodeId != null && _nodeObjects.TryGetValue(envelope.nodeId, out var nodeObject) && nodeObject != null)
                {
                    TransitionController.Play(nodeObject, t =>
                    {
                        var s = 0.25f + 0.05f * Mathf.Sin(t * Mathf.PI);
                        nodeObject.transform.localScale = new Vector3(s, s, s);
                    }, MicroAnimations.EaseSpring, MotionProfile.Acknowledge);
                }
            }
        }

        private void Start()
        {
            _rig = gameObject.GetComponent<CameraRig>() ?? gameObject.AddComponent<CameraRig>();
            _navigation = gameObject.AddComponent<SpatialNavigation>();
            _navigation.BindRig(_rig);

            var breadcrumbHost = new GameObject("WeftBreadcrumb");
            breadcrumbHost.transform.SetParent(Camera.main != null ? Camera.main.transform : transform, false);
            breadcrumbHost.transform.localPosition = new Vector3(0f, -0.35f, 1.0f);
            breadcrumbHost.AddComponent<SpatialBreadcrumb>().Bind(_navigation, breadcrumbHost.transform);

            // Graph source: API first, labelled demo fallback.
            if (ServiceLocator.TryGet<Config>(out var config) && !config.DemoMode)
            {
                StartCoroutine(LoadGraphFromApi());
            }
            else
            {
                var demo = DemoEventSource.ReadDemoGraph();
                if (demo != null) BuildFromGraph(demo);
            }
        }

        private IEnumerator LoadGraphFromApi()
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) yield break;
            var task = api.GetAsync("/workflows");
            while (!task.IsCompleted) yield return null;

            var result = task.Result;
            if (!result.Ok || result.Body == null)
            {
                Debug.LogWarning("[Loom] workflow list unavailable: " +
                    (result.Error != null ? result.Error.Message : "empty response"));
                yield break;
            }

            var entries = result.Body.Get("entries") ?? result.Body;
            if (entries.Kind == JsonKind.Array && entries.Count > 0)
            {
                var workflowId = entries.Child(0)?.Str("id");
                if (!string.IsNullOrEmpty(workflowId))
                {
                    StartCoroutine(LoadVersionFromApi(workflowId));
                }
            }
        }

        private IEnumerator LoadVersionFromApi(string workflowId)
        {
            if (!ServiceLocator.TryGet<ApiClient>(out var api)) yield break;
            var task = api.GetAsync("/workflows/" + workflowId + "/versions");
            while (!task.IsCompleted) yield return null;
            var result = task.Result;
            if (!result.Ok || result.Body == null) yield break;

            var entries = result.Body.Get("entries") ?? result.Body;
            if (entries.Kind == JsonKind.Array && entries.Count > 0)
            {
                var graphNode = entries.Child(0)?.Get("graph");
                if (graphNode != null)
                {
                    BuildFromGraph(WorkflowGraphDto.FromJson(graphNode));
                }
            }
        }
    }
}
