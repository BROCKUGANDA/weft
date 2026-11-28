using System;
using System.Collections.Generic;

namespace Weft.Data
{
    /// <summary>Mirrors the Agent shape (canonical fields only).</summary>
    public sealed class AgentDto
    {
        public string id;
        public string name;
        public string roleTemplate;      // research|analysis|…|custom
        public string lifecycleState;    // draft…archived
        public string currentVersionId;
        public string workspaceId;
        public JsonNode config;

        public static AgentDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new AgentDto
            {
                id = node.Str("id"),
                name = node.Str("name", "agent"),
                roleTemplate = node.Str("roleTemplate", node.Str("role", "custom")),
                lifecycleState = node.Str("lifecycleState", node.Str("state", "draft")),
                currentVersionId = node.Str("currentVersionId", node.Str("versionId")),
                workspaceId = node.Str("workspaceId"),
                config = node.Get("config")
            };
        }
    }

    /// <summary>Mirrors WorkflowRun.</summary>
    public sealed class WorkflowRunDto
    {
        public string id;
        public string workflowVersionId;
        public string state;              // wire RunState
        public string mode;               // simulation|prepared|authorized
        public long queuedAtMs;
        public JsonNode cost;
        public string contentHash;

        public static WorkflowRunDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new WorkflowRunDto
            {
                id = node.Str("id"),
                workflowVersionId = node.Str("workflowVersionId", node.Str("workflowId")),
                state = node.Str("state", "queued"),
                mode = node.Str("mode", "prepared"),
                queuedAtMs = node.Long("queuedAt", 0),
                cost = node.Get("cost"),
                contentHash = node.Str("contentHash")
            };
        }
    }

    /// <summary>Mirrors AgentRun.</summary>
    public sealed class AgentRunDto
    {
        public string id;
        public string runId;
        public string agentId;
        public string nodeId;
        public string state;
        public string visualState;

        public static AgentRunDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new AgentRunDto
            {
                id = node.Str("id"),
                runId = node.Str("runId"),
                agentId = node.Str("agentId"),
                nodeId = node.Str("nodeId"),
                state = node.Str("state", "queued"),
                visualState = node.Str("visualState")
            };
        }
    }

    /// <summary>Mirrors ToolRun.</summary>
    public sealed class ToolRunDto
    {
        public string id;
        public string runId;
        public string toolDefinitionId;
        public string nodeId;
        public string state;
        public JsonNode usage;

        public static ToolRunDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new ToolRunDto
            {
                id = node.Str("id"),
                runId = node.Str("runId"),
                toolDefinitionId = node.Str("toolDefinitionId"),
                nodeId = node.Str("nodeId"),
                state = node.Str("state", "queued"),
                usage = node.Get("usage")
            };
        }
    }

    /// <summary>Mirrors ApprovalRequest.</summary>
    public sealed class ApprovalRequestDto
    {
        public string id;
        public string runId;
        public string nodeId;
        public string status;             // pending|approved|rejected|expired
        public string requiredRole;
        public int requiredApprovals;
        public int receivedApprovals;
        public string operationFingerprint;
        public string[] allowedOperations;
        public long expiresAtMs;
        public string summary;

        public static ApprovalRequestDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            var dto = new ApprovalRequestDto
            {
                id = node.Str("id"),
                runId = node.Str("runId"),
                nodeId = node.Str("nodeId"),
                status = node.Str("status", "pending"),
                requiredRole = node.Str("requiredRole", "reviewer"),
                requiredApprovals = node.Int("requiredApprovals", 1),
                receivedApprovals = node.Int("receivedApprovals", 0),
                operationFingerprint = node.Str("operationFingerprint"),
                expiresAtMs = node.Long("expiresAt", 0),
                summary = node.Str("summary")
            };
            var ops = node.Get("allowedOperations");
            if (ops != null && ops.Kind == JsonKind.Array && ops.Count > 0)
            {
                var list = new string[ops.Count];
                for (int i = 0; i < ops.Count; i++) list[i] = ops.Child(i)?.StringValue ?? string.Empty;
                dto.allowedOperations = list;
            }
            return dto;
        }
    }

    /// <summary>Mirrors TraceRecord.</summary>
    public sealed class TraceRecordDto
    {
        public string id;
        public string runId;
        public string eventType;
        public long sequence;
        public string nodeId;
        public string occurredAt;
        public JsonNode meta;

        public static TraceRecordDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new TraceRecordDto
            {
                id = node.Str("id"),
                runId = node.Str("runId"),
                eventType = node.Str("eventType", node.Str("type")),
                sequence = node.Long("sequence", 0),
                nodeId = node.Str("nodeId"),
                occurredAt = node.Str("occurredAt"),
                meta = node.Get("meta")
            };
        }
    }

    /// <summary>Mirrors Checkpoint (retryable checkpoints for replay).</summary>
    public sealed class CheckpointDto
    {
        public string id;
        public string runId;
        public long sequence;
        public string nodeId;
        public string label;

        public static CheckpointDto FromJson(JsonNode node)
        {
            if (node == null) return null;
            return new CheckpointDto
            {
                id = node.Str("id"),
                runId = node.Str("runId"),
                sequence = node.Long("sequence", 0),
                nodeId = node.Str("nodeId"),
                label = node.Str("label")
            };
        }
    }

    /// <summary>Mirrors ReplayTimeline.</summary>
    public sealed class ReplayTimelineDto
    {
        public string runId;
        public long firstSequence;
        public long lastSequence;
        public List<EventEnvelopeDto> events = new List<EventEnvelopeDto>(64);
        public List<CheckpointDto> checkpoints = new List<CheckpointDto>(8);

        public static ReplayTimelineDto FromJson(JsonNode node)
        {
            var dto = new ReplayTimelineDto();
            if (node == null) return dto;
            dto.runId = node.Str("runId");
            dto.firstSequence = node.Long("firstSequence", 0);
            dto.lastSequence = node.Long("lastSequence", 0);
            var events = node.Get("events");
            if (events != null && events.Kind == JsonKind.Array)
            {
                for (int i = 0; i < events.Count; i++)
                {
                    var envelope = EventEnvelopeDto.FromJson(events.Child(i));
                    if (envelope != null) dto.events.Add(envelope);
                }
            }
            var cps = node.Get("checkpoints");
            if (cps != null && cps.Kind == JsonKind.Array)
            {
                for (int i = 0; i < cps.Count; i++)
                {
                    var cp = CheckpointDto.FromJson(cps.Child(i));
                    if (cp != null) dto.checkpoints.Add(cp);
                }
            }
            return dto;
        }
    }

    /// <summary>Mirrors EvaluationComparison — measured results only.</summary>
    public sealed class EvaluationComparisonDto
    {
        public string evaluationRunId;
        public string[] candidateIds = Array.Empty<string>();
        public string[] metrics = Array.Empty<string>();
        public double[,] scores; // [candidate][metric]

        public static EvaluationComparisonDto FromJson(JsonNode node)
        {
            var dto = new EvaluationComparisonDto();
            if (node == null) return dto;
            dto.evaluationRunId = node.Str("evaluationRunId", node.Str("id"));
            var candidates = node.Get("candidates");
            var metrics = node.Get("metrics");
            if (candidates == null || metrics == null ||
                candidates.Kind != JsonKind.Array || metrics.Kind != JsonKind.Array)
            {
                return dto;
            }
            int c = candidates.Count, m = metrics.Count;
            dto.candidateIds = new string[c];
            for (int i = 0; i < c; i++) dto.candidateIds[i] = candidates.Child(i)?.Str("candidateId") ?? candidates.Child(i)?.StringValue;
            dto.metrics = new string[m];
            for (int j = 0; j < m; j++) dto.metrics[j] = metrics.Child(j)?.Str("metric") ?? metrics.Child(j)?.StringValue;
            var rows = node.Get("scores");
            dto.scores = new double[c, m];
            if (rows != null && rows.Kind == JsonKind.Array)
            {
                for (int i = 0; i < c && i < rows.Count; i++)
                {
                    var row = rows.Child(i);
                    if (row == null || row.Kind != JsonKind.Array) continue;
                    for (int j = 0; j < m && j < row.Count; j++)
                    {
                        dto.scores[i, j] = row.Child(j)?.NumberValue ?? 0d;
                    }
                }
            }
            return dto;
        }
    }

    /// <summary>Mirrors UsageSummary (cost meter source).</summary>
    public sealed class UsageSummaryDto
    {
        public string currency = "USD";
        public double totalCost;
        public double budgetCap;
        public JsonNode raw;

        public static UsageSummaryDto FromJson(JsonNode node)
        {
            if (node == null) return new UsageSummaryDto();
            var dto = new UsageSummaryDto
            {
                currency = node.Str("currency", "USD"),
                totalCost = node.Num("totalCost", node.Num("total", 0)),
                budgetCap = node.Num("budgetCap", node.Num("cap", 0)),
                raw = node
            };
            return dto;
        }
    }
}
