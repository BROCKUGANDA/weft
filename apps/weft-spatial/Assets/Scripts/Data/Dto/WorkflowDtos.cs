using System;
using System.Collections.Generic;

namespace Weft.Data
{
    /// <summary>Mirrors WORKFLOW_NODE_KINDS in @weft/shared-types workflow.ts.</summary>
    public enum WorkflowNodeKind
    {
        Agent, Tool, Trigger, Input, Output, ContextSource, Memory, Transform,
        Condition, ParallelBranch, Join, VerificationGate, ApprovalGate,
        Delay, Retry, ExceptionHandler, End
    }

    public static class NodeKinds
    {
        public static WorkflowNodeKind Parse(string value)
        {
            switch (value)
            {
                case "agent": return WorkflowNodeKind.Agent;
                case "tool": return WorkflowNodeKind.Tool;
                case "trigger": return WorkflowNodeKind.Trigger;
                case "input": return WorkflowNodeKind.Input;
                case "output": return WorkflowNodeKind.Output;
                case "context_source": return WorkflowNodeKind.ContextSource;
                case "memory": return WorkflowNodeKind.Memory;
                case "transform": return WorkflowNodeKind.Transform;
                case "condition": return WorkflowNodeKind.Condition;
                case "parallel_branch": return WorkflowNodeKind.ParallelBranch;
                case "join": return WorkflowNodeKind.Join;
                case "verification_gate": return WorkflowNodeKind.VerificationGate;
                case "approval_gate": return WorkflowNodeKind.ApprovalGate;
                case "delay": return WorkflowNodeKind.Delay;
                case "retry": return WorkflowNodeKind.Retry;
                case "exception_handler": return WorkflowNodeKind.ExceptionHandler;
                case "end": return WorkflowNodeKind.End;
                default: return WorkflowNodeKind.Transform;
            }
        }

        public static string ToWire(WorkflowNodeKind kind)
        {
            switch (kind)
            {
                case WorkflowNodeKind.Agent: return "agent";
                case WorkflowNodeKind.Tool: return "tool";
                case WorkflowNodeKind.Trigger: return "trigger";
                case WorkflowNodeKind.Input: return "input";
                case WorkflowNodeKind.Output: return "output";
                case WorkflowNodeKind.ContextSource: return "context_source";
                case WorkflowNodeKind.Memory: return "memory";
                case WorkflowNodeKind.Transform: return "transform";
                case WorkflowNodeKind.Condition: return "condition";
                case WorkflowNodeKind.ParallelBranch: return "parallel_branch";
                case WorkflowNodeKind.Join: return "join";
                case WorkflowNodeKind.VerificationGate: return "verification_gate";
                case WorkflowNodeKind.ApprovalGate: return "approval_gate";
                case WorkflowNodeKind.Delay: return "delay";
                case WorkflowNodeKind.Retry: return "retry";
                case WorkflowNodeKind.ExceptionHandler: return "exception_handler";
                default: return "end";
            }
        }
    }

    /// <summary>Mirrors EDGE_TYPES in workflow.ts.</summary>
    public enum WorkflowEdgeType { Data, Control, Approval, Error, Memory }

    public static class EdgeTypes
    {
        public static WorkflowEdgeType Parse(string value)
        {
            switch (value)
            {
                case "control": return WorkflowEdgeType.Control;
                case "approval": return WorkflowEdgeType.Approval;
                case "error": return WorkflowEdgeType.Error;
                case "memory": return WorkflowEdgeType.Memory;
                default: return WorkflowEdgeType.Data;
            }
        }

        public static string ToWire(WorkflowEdgeType type)
        {
            switch (type)
            {
                case WorkflowEdgeType.Control: return "control";
                case WorkflowEdgeType.Approval: return "approval";
                case WorkflowEdgeType.Error: return "error";
                case WorkflowEdgeType.Memory: return "memory";
                default: return "data";
            }
        }
    }

    /// <summary>Node record mirroring WorkflowNodeBase + kind-specific fields.</summary>
    public sealed class WorkflowNodeDto
    {
        public string id;
        public WorkflowNodeKind kind;
        public string name;
        public float posX, posY, posZ;
        public string description;
        public string executionLevel; // observe|prepare|review|execute
        public string risk;           // none|low|medium|high|critical
        public long timeoutMs;
        public bool retryable;
        public int maxRetries;
        // kind-specific
        public string agentId;
        public string agentVersionId;
        public string toolDefinitionId;
        public int branchCount;
        public string joinStrategy;
        public string triggerType;
        public int requiredApprovals;
        public int expiryMinutes;
        public string requiredRole;
        public bool bindToOperationFingerprint;
        public JsonNode allowedOperations;
        public string[] handlesKinds;
        public string action;
        public string fallbackNodeId;
        public string outcome;
        public JsonNode config;

        public static WorkflowNodeDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            var pos = node.Get("position");
            var dto = new WorkflowNodeDto
            {
                id = node.Str("id"),
                kind = NodeKinds.Parse(node.Str("kind", "transform")),
                name = node.Str("name", "node"),
                posX = (float)node.Num("x", 0),
                posY = (float)node.Num("y", 0),
                posZ = (float)node.Num("z", 0),
                description = node.Str("description"),
                executionLevel = node.Str("executionLevel"),
                risk = node.Str("risk"),
                timeoutMs = node.Long("timeoutMs", 0),
                retryable = node.Bool("retryable", false),
                maxRetries = node.Int("maxRetries", 0),
                agentId = node.Str("agentId"),
                agentVersionId = node.Str("agentVersionId"),
                toolDefinitionId = node.Str("toolDefinitionId"),
                branchCount = node.Int("branchCount", 0),
                joinStrategy = node.Str("strategy"),
                triggerType = node.Str("triggerType"),
                requiredApprovals = node.Int("requiredApprovals", 0),
                expiryMinutes = node.Int("expiryMinutes", 0),
                requiredRole = node.Str("requiredRole"),
                bindToOperationFingerprint = node.Bool("bindToOperationFingerprint", false),
                allowedOperations = node.Get("allowedOperations"),
                action = node.Str("action"),
                fallbackNodeId = node.Str("fallbackNodeId"),
                outcome = node.Str("outcome"),
                config = node.Get("config")
            };
            var handles = node.Get("handlesKinds");
            if (handles != null && handles.Kind == JsonKind.Array && handles.Count > 0)
            {
                var list = new string[handles.Count];
                for (int i = 0; i < handles.Count; i++) list[i] = handles.Child(i)?.StringValue;
                dto.handlesKinds = list;
            }
            if (pos != null && pos.Kind == JsonKind.Object)
            {
                dto.posX = (float)pos.Num("x", 0);
                dto.posY = (float)pos.Num("y", 0);
                dto.posZ = (float)pos.Num("z", 0);
            }
            return dto;
        }
    }

    /// <summary>Edge record mirroring WorkflowEdge.</summary>
    public sealed class WorkflowEdgeDto
    {
        public string id;
        public string sourceId;
        public string targetId;
        public WorkflowEdgeType type;
        public string sourcePort;
        public string targetPort;
        public string requiredExecutionLevel;
        public string schemaName;
        public string validation; // valid|invalid|unchecked
        public string validationMessage;
        public int version;

        public static WorkflowEdgeDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new WorkflowEdgeDto
            {
                id = node.Str("id"),
                sourceId = node.Str("sourceId"),
                targetId = node.Str("targetId"),
                type = EdgeTypes.Parse(node.Str("type", "data")),
                sourcePort = node.Str("sourcePort"),
                targetPort = node.Str("targetPort"),
                requiredExecutionLevel = node.Str("requiredExecutionLevel"),
                schemaName = node.Str("schemaName"),
                validation = node.Str("validation", "unchecked"),
                validationMessage = node.Str("validationMessage"),
                version = node.Int("version", 1)
            };
        }
    }

    /// <summary>Mirrors WorkflowGraph.</summary>
    public sealed class WorkflowGraphDto
    {
        public List<WorkflowNodeDto> nodes = new List<WorkflowNodeDto>(16);
        public List<WorkflowEdgeDto> edges = new List<WorkflowEdgeDto>(16);

        public static WorkflowGraphDto FromJson(JsonNode node)
        {
            var graph = new WorkflowGraphDto();
            if (node == null) return graph;
            var nodes = node.Get("nodes");
            if (nodes != null && nodes.Kind == JsonKind.Array)
            {
                for (int i = 0; i < nodes.Count; i++)
                {
                    var dto = WorkflowNodeDto.FromJson(nodes.Child(i));
                    if (dto != null && !string.IsNullOrEmpty(dto.id)) graph.nodes.Add(dto);
                }
            }
            var edges = node.Get("edges");
            if (edges != null && edges.Kind == JsonKind.Array)
            {
                for (int i = 0; i < edges.Count; i++)
                {
                    var dto = WorkflowEdgeDto.FromJson(edges.Child(i));
                    if (dto != null && !string.IsNullOrEmpty(dto.id)) graph.edges.Add(dto);
                }
            }
            return graph;
        }
    }

    public enum ValidationSeverity { Error, Warning, Info }

    /// <summary>Mirrors ValidationIssue / ValidationReport.</summary>
    public sealed class ValidationIssueDto
    {
        public string code;
        public ValidationSeverity severity;
        public string message;
        public string nodeId;
        public string edgeId;

        public static ValidationIssueDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            var dto = new ValidationIssueDto
            {
                code = node.Str("code"),
                message = node.Str("message"),
                nodeId = node.Str("nodeId"),
                edgeId = node.Str("edgeId")
            };
            switch (node.Str("severity", "info"))
            {
                case "error": dto.severity = ValidationSeverity.Error; break;
                case "warning": dto.severity = ValidationSeverity.Warning; break;
                default: dto.severity = ValidationSeverity.Info; break;
            }
            return dto;
        }
    }

    public sealed class ValidationReportDto
    {
        public string workflowVersionId;
        public bool valid;
        public int errors;
        public int warnings;
        public List<ValidationIssueDto> issues = new List<ValidationIssueDto>(8);
        public string checkedAt;

        public static ValidationReportDto FromJson(JsonNode node)
        {
            var dto = new ValidationReportDto();
            if (node == null) return dto;
            dto.workflowVersionId = node.Str("workflowVersionId");
            dto.valid = node.Bool("valid", true);
            dto.errors = node.Int("errors", 0);
            dto.warnings = node.Int("warnings", 0);
            dto.checkedAt = node.Str("checkedAt");
            var issues = node.Get("issues");
            if (issues != null && issues.Kind == JsonKind.Array)
            {
                for (int i = 0; i < issues.Count; i++)
                {
                    var issue = ValidationIssueDto.FromJson(issues.Child(i));
                    if (issue != null) dto.issues.Add(issue);
                }
            }
            return dto;
        }
    }
}
