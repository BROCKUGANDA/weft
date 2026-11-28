using System;
using System.Collections.Generic;
using Weft.Data;

namespace Weft.Domain
{
    /// <summary>
    /// Client-side mirror of the server workflow validator. Implements the
    /// structurally checkable subset of <c>VALIDATION_CODES</c>; codes that are
    /// server-authoritative (permissions, credentials, schema registry lookups,
    /// budget accounting, version registry) are intentionally never emitted
    /// here — the client renders the server's ValidationReport for those. Codes
    /// are never invented and never repurposed.
    /// </summary>
    public static class GraphValidation
    {
        /// <summary>Matches VALIDATION_CODES in workflow.ts.</summary>
        public const string MissingInput = "MISSING_INPUT";
        public const string MissingOutput = "MISSING_OUTPUT";
        public const string UnreachableNode = "UNREACHABLE_NODE";
        public const string CircularDependency = "CIRCULAR_DEPENDENCY";
        public const string InvalidCycle = "INVALID_CYCLE";
        public const string IncompatibleSchema = "INCOMPATIBLE_SCHEMA";
        public const string ToolUnavailable = "TOOL_UNAVAILABLE";
        public const string MissingPermission = "MISSING_PERMISSION";
        public const string MissingCredential = "MISSING_CREDENTIAL";
        public const string InvalidApprovalConfig = "INVALID_APPROVAL_CONFIG";
        public const string MissingErrorHandler = "MISSING_ERROR_HANDLER";
        public const string ResourceBudgetViolation = "RESOURCE_BUDGET_VIOLATION";
        public const string UnconnectedNode = "UNCONNECTED_NODE";
        public const string MissingJoin = "MISSING_JOIN";
        public const string InvalidBranch = "INVALID_BRANCH";
        public const string BrokenReference = "BROKEN_REFERENCE";
        public const string VersionMismatch = "VERSION_MISMATCH";
        public const string ExcessiveDepth = "EXCESSIVE_DEPTH";
        public const string CyclePolicy = "CYCLE_POLICY";

        /// <summary>Depth guard; must stay aligned with the server validator.</summary>
        public const int MaxAllowedDepth = 24;

        public static ValidationReportDto Validate(WorkflowGraphDto graph)
        {
            var report = new ValidationReportDto { valid = true };
            if (graph == null)
            {
                report.valid = false;
                report.errors = 1;
                report.issues.Add(new ValidationIssueDto
                {
                    code = BrokenReference,
                    severity = ValidationSeverity.Error,
                    message = "Graph is missing"
                });
                return report;
            }

            var model = new GraphModel(graph);
            report.workflowVersionId = string.Empty;

            bool hasInput = false, hasOutput = false, hasJoin = false, hasExceptionHandler = false;

            foreach (var node in graph.nodes)
            {
                if (node == null) continue;
                switch (node.kind)
                {
                    case WorkflowNodeKind.Input:
                        hasInput = true;
                        break;
                    case WorkflowNodeKind.Output: hasOutput = true; break;
                    case WorkflowNodeKind.Join: hasJoin = true; break;
                    case WorkflowNodeKind.ExceptionHandler: hasExceptionHandler = true; break;
                }
            }

            if (!hasInput)
            {
                Add(report, MissingInput, ValidationSeverity.Error, "Graph declares no input node");
            }
            if (!hasOutput)
            {
                Add(report, MissingOutput, ValidationSeverity.Error, "Graph declares no output node");
            }

            var topology = model.Topology;

            if (topology.CyclicNodeIds.Count > 0)
            {
                bool humanGateInCycle = false, triggerInCycle = false;
                for (int i = 0; i < topology.CyclicNodeIds.Count; i++)
                {
                    var node = model.Node(topology.CyclicNodeIds[i]);
                    if (node == null) continue;
                    if (node.kind == WorkflowNodeKind.ApprovalGate || node.kind == WorkflowNodeKind.VerificationGate)
                        humanGateInCycle = true;
                    if (node.kind == WorkflowNodeKind.Trigger) triggerInCycle = true;
                }
                if (humanGateInCycle)
                {
                    Add(report, CyclePolicy, ValidationSeverity.Error,
                        "Cycle passes through an approval or verification gate");
                }
                if (triggerInCycle)
                {
                    Add(report, InvalidCycle, ValidationSeverity.Error,
                        "Cycle passes through a trigger node");
                }
                Add(report, CircularDependency, ValidationSeverity.Error,
                    "Graph contains " + topology.CyclicNodeIds.Count + " cyclic node(s)");
            }

            // Reachability over the acyclic part: nodes that are neither roots
            // nor reachable are unreachable; fully disconnected nodes are
            // UNCONNECTED_NODE instead.
            for (int i = 0; i < graph.nodes.Count; i++)
            {
                var node = graph.nodes[i];
                if (node == null || string.IsNullOrEmpty(node.id)) continue;

                bool hasAnyEdge = model.Incoming(node.id).Count > 0 || model.Outgoing(node.id).Count > 0;
                if (!hasAnyEdge)
                {
                    Add(report, UnconnectedNode, ValidationSeverity.Warning,
                        "Node '" + node.name + "' has no edges", node.id);
                    continue;
                }

                if (topology.TopologicalOrder != null && !topology.Roots.Contains(node.id))
                {
                    // Reachable = appears in topological order with depth > 0 or is a root.
                    bool reachable = topology.Depths.TryGetValue(node.id, out var depth) && depth > 0;
                    bool isTriggerRoot = node.kind == WorkflowNodeKind.Trigger;
                    if (!reachable && !isTriggerRoot)
                    {
                        Add(report, UnreachableNode, ValidationSeverity.Warning,
                            "Node '" + node.name + "' is unreachable from any entry", node.id);
                    }
                }
            }

            // Edges must reference existing nodes.
            for (int i = 0; i < graph.edges.Count; i++)
            {
                var edge = graph.edges[i];
                if (edge == null) continue;
                if (model.Node(edge.sourceId) == null || model.Node(edge.targetId) == null)
                {
                    Add(report, BrokenReference, ValidationSeverity.Error,
                        "Edge references a missing node", null, edge.id);
                }
            }

            // Kind-specific structural rules.
            for (int i = 0; i < graph.nodes.Count; i++)
            {
                var node = graph.nodes[i];
                if (node == null) continue;

                switch (node.kind)
                {
                    case WorkflowNodeKind.ParallelBranch:
                        if (node.branchCount < 2)
                        {
                            Add(report, InvalidBranch, ValidationSeverity.Error,
                                "parallel_branch '" + node.name + "' declares branchCount=" + node.branchCount, node.id);
                        }
                        else if (!hasJoin)
                        {
                            Add(report, MissingJoin, ValidationSeverity.Warning,
                                "Fan-out has no join node to converge into", node.id);
                        }
                        break;

                    case WorkflowNodeKind.ApprovalGate:
                        if (node.requiredApprovals < 1 || node.expiryMinutes < 1 ||
                            (node.bindToOperationFingerprint && (node.allowedOperations == null || node.allowedOperations.Count == 0)))
                        {
                            Add(report, InvalidApprovalConfig, ValidationSeverity.Error,
                                "approval_gate '" + node.name + "' has an unusable policy", node.id);
                        }
                        break;

                    case WorkflowNodeKind.Tool:
                        if (string.IsNullOrEmpty(node.toolDefinitionId))
                        {
                            Add(report, ToolUnavailable, ValidationSeverity.Error,
                                "Tool node '" + node.name + "' has no toolDefinitionId", node.id);
                        }
                        break;

                    case WorkflowNodeKind.Agent:
                        if (string.IsNullOrEmpty(node.agentId) || string.IsNullOrEmpty(node.agentVersionId))
                        {
                            Add(report, BrokenReference, ValidationSeverity.Error,
                                "Agent node '" + node.name + "' is missing an agent reference", node.id);
                        }
                        break;

                    case WorkflowNodeKind.VerificationGate:
                        if (string.IsNullOrEmpty(node.fallbackNodeId) && !hasExceptionHandler)
                        {
                            Add(report, MissingErrorHandler, ValidationSeverity.Warning,
                                "verification_gate '" + node.name + "' has no failure route", node.id);
                        }
                        break;
                }
            }

            if (topology.MaxDepth > MaxAllowedDepth)
            {
                Add(report, ExcessiveDepth, ValidationSeverity.Warning,
                    "Deepest path is " + topology.MaxDepth + " nodes (max " + MaxAllowedDepth + ")");
            }

            report.errors = 0;
            report.warnings = 0;
            for (int i = 0; i < report.issues.Count; i++)
            {
                if (report.issues[i].severity == ValidationSeverity.Error) report.errors++;
                else if (report.issues[i].severity == ValidationSeverity.Warning) report.warnings++;
            }
            report.valid = report.errors == 0;
            report.checkedAt = DateTime.UtcNow.ToString("o");
            return report;
        }

        private static bool IsInputRequired(WorkflowNodeDto node)
        {
            var config = node.config;
            if (config != null && config.Kind == JsonKind.Object && config.Get("required") != null)
            {
                return config.Bool("required", true);
            }
            return true;
        }

        private static void Add(ValidationReportDto report, string code, ValidationSeverity severity,
            string message, string nodeId = null, string edgeId = null)
        {
            report.issues.Add(new ValidationIssueDto
            {
                code = code,
                severity = severity,
                message = message,
                nodeId = nodeId,
                edgeId = edgeId
            });
        }
    }
}
