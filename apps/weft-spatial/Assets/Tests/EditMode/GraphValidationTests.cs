using NUnit.Framework;
using Weft.Data;
using Weft.Domain;

namespace Weft.Tests
{
    /// <summary>
    /// Locks the client-side validator: only VALIDATION_CODES from the shared
    /// package, only the deterministic structural subset (see GraphValidation).
    /// </summary>
    public static class TestGraphs
    {
        public static WorkflowGraphDto ValidGraph()
        {
            var graph = new WorkflowGraphDto();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_in", kind = WorkflowNodeKind.Input, name = "in" });
            graph.nodes.Add(new WorkflowNodeDto
            {
                id = "wfn_agent", kind = WorkflowNodeKind.Agent, name = "agent",
                agentId = "agt_01JDEM0AGT0000000000000001",
                agentVersionId = "agv_01JDEM0AGV0000000000000001"
            });
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_out", kind = WorkflowNodeKind.Output, name = "out" });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_1", sourceId = "wfn_in", targetId = "wfn_agent", type = WorkflowEdgeType.Data });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_2", sourceId = "wfn_agent", targetId = "wfn_out", type = WorkflowEdgeType.Data });
            return graph;
        }
    }

    public sealed class GraphValidationTests
    {
        private static ValidationReportDto Validate(WorkflowGraphDto graph)
        {
            return GraphValidation.Validate(graph);
        }

        [Test]
        public void ValidGraph_HasNoErrors()
        {
            var report = Validate(TestGraphs.ValidGraph());
            Assert.AreEqual(0, report.errors, "valid graph must produce zero errors");
            Assert.IsTrue(report.valid);
        }

        [Test]
        public void MissingOutput_IsReported()
        {
            var graph = new WorkflowGraphDto();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_in", kind = WorkflowNodeKind.Input, name = "in" });
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_agent", kind = WorkflowNodeKind.Agent, name = "a", agentId = "agt_x", agentVersionId = "agv_x" });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_1", sourceId = "wfn_in", targetId = "wfn_agent", type = WorkflowEdgeType.Data });

            var report = Validate(graph);
            Assert.AreEqual("MISSING_OUTPUT", report.issues[0].code);
            Assert.IsFalse(report.valid);
        }

        [Test]
        public void Cycle_IsCircularDependencyError()
        {
            var graph = TestGraphs.ValidGraph();
            // a→out plus out→a closes a loop.
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_3", sourceId = "wfn_out", targetId = "wfn_agent", type = WorkflowEdgeType.Data });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "CIRCULAR_DEPENDENCY"), "cycle must map to CIRCULAR_DEPENDENCY");
        }

        [Test]
        public void ApprovalGateInCycle_IsCyclePolicyError()
        {
            var graph = TestGraphs.ValidGraph();
            graph.nodes.Add(new WorkflowNodeDto
            {
                id = "wfn_gate", kind = WorkflowNodeKind.ApprovalGate, name = "gate",
                requiredApprovals = 1, expiryMinutes = 60
            });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_g1", sourceId = "wfn_out", targetId = "wfn_gate", type = WorkflowEdgeType.Control });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_g2", sourceId = "wfn_gate", targetId = "wfn_agent", type = WorkflowEdgeType.Control });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "CYCLE_POLICY"), "cycle through a human gate must be CYCLE_POLICY");
        }

        [Test]
        public void ApprovalGateWithoutPolicy_IsInvalidApprovalConfig()
        {
            var graph = TestGraphs.ValidGraph();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_gate", kind = WorkflowNodeKind.ApprovalGate, name = "gate", requiredApprovals = 0, expiryMinutes = 0 });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_g1", sourceId = "wfn_agent", targetId = "wfn_gate", type = WorkflowEdgeType.Approval });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "INVALID_APPROVAL_CONFIG"));
        }

        [Test]
        public void OrphanNode_IsUnconnectedNode()
        {
            var graph = TestGraphs.ValidGraph();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_orphan", kind = WorkflowNodeKind.Transform, name = "orphan" });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "UNCONNECTED_NODE"));
        }

        [Test]
        public void BrokenEdgeReference_IsBrokenReference()
        {
            var graph = TestGraphs.ValidGraph();
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_x", sourceId = "wfn_ghost", targetId = "wfn_out", type = WorkflowEdgeType.Data });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "BROKEN_REFERENCE"));
        }

        [Test]
        public void BranchWithoutJoin_IsMissingJoinWarning()
        {
            var graph = TestGraphs.ValidGraph();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_branch", kind = WorkflowNodeKind.ParallelBranch, name = "fan", branchCount = 3 });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_b", sourceId = "wfn_agent", targetId = "wfn_branch", type = WorkflowEdgeType.Control });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "MISSING_JOIN"));
            // Warnings never mark the graph invalid.
            Assert.IsTrue(report.valid);
        }

        [Test]
        public void SingleBranchCount_IsInvalidBranch()
        {
            var graph = TestGraphs.ValidGraph();
            graph.nodes.Add(new WorkflowNodeDto { id = "wfn_branch", kind = WorkflowNodeKind.ParallelBranch, name = "fan", branchCount = 1 });
            graph.edges.Add(new WorkflowEdgeDto { id = "wfe_b", sourceId = "wfn_agent", targetId = "wfn_branch", type = WorkflowEdgeType.Control });

            var report = Validate(graph);
            Assert.IsTrue(HasCode(report, "INVALID_BRANCH"));
            Assert.IsFalse(report.valid);
        }

        [Test]
        public void ServerOnlyCodes_AreNeverEmittedClientSide()
        {
            var report = Validate(TestGraphs.ValidGraph());
            foreach (var issue in report.issues)
            {
                Assert.IsFalse(issue.code == "MISSING_PERMISSION" || issue.code == "MISSING_CREDENTIAL" ||
                               issue.code == "VERSION_MISMATCH" || issue.code == "RESOURCE_BUDGET_VIOLATION",
                    "server-authoritative codes must not be invented client-side: " + issue.code);
            }
        }

        [Test]
        public void DemoMissionGraph_ParsesAndValidates()
        {
            // The bundled demo graph must be structurally valid.
            Assert.IsNotNull(LoadDemoGraphJson(), "StreamingAssets/demo-mission.json must exist");
            Assert.IsTrue(Weft.Data.JsonNode.TryParse(LoadDemoGraphJson(), out var node));
            var graph = WorkflowGraphDto.FromJson(node.Get("graph"));
            Assert.AreEqual(15, graph.nodes.Count, "demo graph node count");
            var report = Validate(graph);
            Assert.AreEqual(0, report.errors, "INCIDENT WEAVE graph must validate clean: " +
                Describe(report));
        }

        private static string LoadDemoGraphJson()
        {
            var path = System.IO.Path.Combine(UnityEngine.Application.streamingAssetsPath, "demo-mission.json");
            return System.IO.File.Exists(path) ? System.IO.File.ReadAllText(path) : null;
        }

        private static bool HasCode(ValidationReportDto report, string code)
        {
            for (int i = 0; i < report.issues.Count; i++)
            {
                if (report.issues[i].code == code) return true;
            }
            return false;
        }

        private static string Describe(ValidationReportDto report)
        {
            var sb = new System.Text.StringBuilder();
            for (int i = 0; i < report.issues.Count; i++)
            {
                sb.Append(report.issues[i].code).Append("; ");
            }
            return sb.ToString();
        }
    }
}
