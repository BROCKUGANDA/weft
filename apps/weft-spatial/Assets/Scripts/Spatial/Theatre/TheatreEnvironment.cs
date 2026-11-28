using UnityEngine;
using Weft.Animation;
using Weft.Core;
using Weft.Data;
using Weft.Domain;
using Weft.Materials;
using Weft.Spatial.Loom;
using Weft.UI;

namespace Weft.Spatial.Theatre
{
    /// <summary>
    /// The Theatre: live execution visualization. Wires the event stream to the
    /// ExecutionAnimator, filaments, run controls, approval queue and the
    /// FROZEN VIEW indicator. Shows the SIMULATION badge whenever demo data is
    /// the source. Graph geometry mirrors the Loom layout.
    /// </summary>
    public sealed class TheatreEnvironment : MonoBehaviour
    {
        private GraphModel _graph;
        private readonly System.Collections.Generic.Dictionary<string, GameObject> _nodeObjects =
            new System.Collections.Generic.Dictionary<string, GameObject>(32, StringComparer.Ordinal);

        private ExecutionAnimator _animator;
        private FilamentRenderer _filaments;
        private DataPrism _dataPrism;
        private ResultMarker _resultMarker;
        private RunControls _runControls;
        private ApprovalQueuePanel _approvalQueue;
        private StatusPill _frozenPill;
        private StatusPill _runStatePill;
        private GameObject _simulationBadge;

        private void Start()
        {
            BuildEnvironment();
            BindEvents();
        }

        private void BuildEnvironment()
        {
            _animator = gameObject.GetComponent<ExecutionAnimator>() ?? gameObject.AddComponent<ExecutionAnimator>();

            var filamentHost = new GameObject("Filaments");
            filamentHost.transform.SetParent(transform, false);
            _filaments = filamentHost.AddComponent<FilamentRenderer>();

            var prismHost = GameObject.CreatePrimitive(PrimitiveType.Cube);
            Destroy(prismHost.GetComponent<Collider>());
            prismHost.name = "DataPrism";
            prismHost.transform.SetParent(transform, false);
            prismHost.transform.localPosition = new Vector3(0f, 1.6f, 0f);
            prismHost.transform.localScale = Vector3.one * 0.2f;
            prismHost.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.HolographicMesh);
            _dataPrism = prismHost.AddComponent<DataPrism>();

            var markerHost = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(markerHost.GetComponent<Collider>());
            markerHost.name = "ResultMarker";
            markerHost.transform.SetParent(transform, false);
            markerHost.transform.localPosition = new Vector3(0f, 2.2f, -0.8f);
            markerHost.transform.localScale = Vector3.one * 0.12f;
            markerHost.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.CeramicPearl);
            _resultMarker = markerHost.AddComponent<ResultMarker>();

            var fractureHost = new GameObject("FractureSurface", typeof(Renderer), typeof(MeshFilter));
            fractureHost.transform.SetParent(transform, false);
            fractureHost.transform.localPosition = new Vector3(0f, 1.2f, -2.4f);
            fractureHost.transform.localScale = Vector3.one * 1.2f;
            fractureHost.GetComponent<MeshFilter>().sharedMesh = NewQuad();
            fractureHost.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.WarningFracture);
            var fracture = fractureHost.AddComponent<FractureEffect>();

            _animator.Bind(_filaments, fracture, _resultMarker, _dataPrism);

            // Panels: run controls + approval queue + status pills.
            var controlsHost = new GameObject("RunControlsPanel");
            controlsHost.transform.SetParent(Camera.main != null ? Camera.main.transform : transform, false);
            controlsHost.transform.localPosition = new Vector3(-0.9f, -0.1f, 1.1f);
            _runControls = controlsHost.AddComponent<RunControls>();

            var approvalHost = new GameObject("ApprovalQueuePanel");
            approvalHost.transform.SetParent(controlsHost.transform, false);
            approvalHost.transform.localPosition = new Vector3(1.2f, 0f, 0f);
            _approvalQueue = approvalHost.AddComponent<ApprovalQueuePanel>();

            var pillHost = new GameObject("StatusPills", typeof(RectTransform));
            pillHost.transform.SetParent(Camera.main != null ? Camera.main.transform : transform, false);
            var canvas = UiFactory.Canvas(pillHost, 0.5f, 0.1f, 30);
            canvas.worldCamera = Camera.main;
            _frozenPill = StatusPill.Create(canvas.transform, "FrozenPill", "FROZEN VIEW — backend live", "warning");
            _frozenPill.gameObject.SetActive(false);
            _runStatePill = StatusPill.Create(canvas.transform, "RunStatePill", "idle", "offline");
            var pillRect = (RectTransform)_runStatePill.transform;
            pillRect.anchoredPosition = new Vector2(0f, -40f);

            // Simulation badge — visible whenever the labelled demo source feeds events.
            _simulationBadge = new GameObject("SimulationBadge", typeof(RectTransform));
            _simulationBadge.transform.SetParent(pillHost.transform, false);
            var badgeBacking = UiFactory.Backing(_simulationBadge.transform, "BadgeBacking", new Vector2(0f, 40f),
                new Vector2(260f, 28f), ThemeManager.Instance.PanelMaterial);
            UiFactory.Label(_simulationBadge.transform, "BadgeText", "SIMULATION — demo event stream", "micro-label",
                Vector2.zero, new Vector2(256f, 24f), TextAnchor.MiddleCenter);
            _simulationBadge.SetActive(false);

            pillHost.transform.localPosition = new Vector3(0f, -0.42f, 1.05f);
        }

        private static Mesh NewQuad()
        {
            var mesh = new Mesh { name = "WeftQuad" };
            mesh.vertices = new[]
            {
                new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f),
                new Vector3(-0.5f, 0.5f, 0f), new Vector3(0.5f, 0.5f, 0f)
            };
            mesh.uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 1), new Vector2(1, 1) };
            mesh.triangles = new[] { 0, 2, 1, 2, 3, 1 };
            mesh.RecalculateNormals();
            return mesh;
        }

        private void BindEvents()
        {
            _animator.ApprovalRequested += OnApprovalRequested;
            _animator.RunStateChanged += OnRunStateChanged;
            AppState.Instance.EventReceived += OnEvent;
        }

        private void OnDestroy()
        {
            if (_animator != null)
            {
                _animator.ApprovalRequested -= OnApprovalRequested;
                _animator.RunStateChanged -= OnRunStateChanged;
            }
            AppState.Instance.EventReceived -= OnEvent;
        }

        private void OnEvent(EventEnvelopeDto envelope)
        {
            if (envelope.IsDemoSource && _simulationBadge != null) _simulationBadge.SetActive(true);

            // Trace Explorer + filaments bind here through the graph geometry.
            if (envelope.type == "edge.traversed" && _graph != null)
            {
                var from = _graph.Node(envelope.nodeId ?? string.Empty);
                if (from != null && _nodeObjects.TryGetValue(from.id, out var fromObject) && fromObject != null)
                {
                    _filaments.Bind(envelope, fromObject.transform.position, transform.position);
                }
            }
        }

        private void OnApprovalRequested(EventEnvelopeDto envelope)
        {
            if (_approvalQueue != null) _approvalQueue.Enqueue(envelope);
        }

        private void OnRunStateChanged(string runId, WeftRunState state)
        {
            if (_runStatePill == null) return;
            string role;
            switch (state)
            {
                case WeftRunState.Running: role = "pending"; break;
                case WeftRunState.Completed: role = "success"; break;
                case WeftRunState.Failed: role = "critical"; break;
                case WeftRunState.Cancelled:
                case WeftRunState.Expired: role = "offline"; break;
                case WeftRunState.WaitingForApproval: role = "blocked"; break;
                default: role = "pending"; break;
            }
            _runStatePill.SetRole(role, "run: " + state.ToString().ToLowerInvariant());

            if (RunStates.IsActive(state) && !string.IsNullOrEmpty(runId))
            {
                _runControls.BindRun(runId);
                var stream = ServiceLocator.Get<EventStreamClient>();
                if (stream != null) stream.TrackRun(runId);
            }
        }

        /// <summary>Loads the graph geometry (API or labelled demo).</summary>
        public void BuildFromGraph(WorkflowGraphDto graph)
        {
            _graph = new GraphModel(graph);
            var tokens = DesignTokenImporter.GetOrFallback();
            var layout = WorkspaceLayout.LayoutDepthRows(_graph.NodeCount, tokens.NodeSpacingM, tokens.WorkspaceRadiusM);

            int i = 0;
            foreach (var node in _graph.Nodes)
            {
                var nodeObject = GameObject.CreatePrimitive(PrimitiveType.Cube);
                Destroy(nodeObject.GetComponent<Collider>());
                nodeObject.name = "node:" + node.id;
                nodeObject.transform.SetParent(transform, false);
                nodeObject.transform.localPosition = layout[i];
                nodeObject.transform.localScale = Vector3.one * 0.25f;
                nodeObject.GetComponent<Renderer>().sharedMaterial = MaterialLibrary.Instance.Get(WeftMaterial.ObsidianGlass);
                _nodeObjects[node.id] = nodeObject;
                _animator.RegisterNodeObject(node.id, nodeObject);
                i++;
            }

            var report = GraphValidation.Validate(graph);
            if (!report.valid)
            {
                // Validation surfaces in-world: fracture-tinted problem nodes.
                for (int v = 0; v < report.issues.Count; v++)
                {
                    var issue = report.issues[v];
                    if (issue.nodeId != null && _nodeObjects.TryGetValue(issue.nodeId, out var problemObject) && problemObject != null)
                    {
                        problemObject.AddComponent<FractureEffect>().Trigger();
                    }
                }
            }
        }
    }
}
