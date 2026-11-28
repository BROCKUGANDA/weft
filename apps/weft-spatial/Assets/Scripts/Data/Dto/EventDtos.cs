using System;
using System.Collections.Generic;

namespace Weft.Data
{
    /// <summary>Severity of a WeftErrorPayload, mirrored from @weft/shared-types.</summary>
    public enum WeftSeverity { Info, Warning, Error, Critical }

    /// <summary>
    /// Mirrors <c>WeftErrorPayload</c> in packages/shared-types/src/ids.ts.
    /// Error codes use the canonical WEFT-*-### vocabulary — never invented here.
    /// </summary>
    public sealed class WeftError
    {
        public string Code;
        public WeftSeverity Severity;
        public string Message;
        public string CorrelationId;
        public string OccurredAt;
        public bool Retryable;
        public string Recovery;

        public static WeftError FromJson(JsonNode node)
        {
            if (node == null) return null;
            var err = new WeftError
            {
                Code = node.Str("code", "WEFT-PLATFORM-001"),
                Message = node.Str("message", "Unspecified backend error"),
                CorrelationId = node.Str("correlationId"),
                OccurredAt = node.Str("occurredAt"),
                Retryable = node.Bool("retryable", false),
                Recovery = node.Str("recovery")
            };
            var severity = node.Str("severity", "error");
            switch (severity)
            {
                case "info": err.Severity = WeftSeverity.Info; break;
                case "warning": err.Severity = WeftSeverity.Warning; break;
                case "critical": err.Severity = WeftSeverity.Critical; break;
                default: err.Severity = WeftSeverity.Error; break;
            }
            return err;
        }
    }

    /// <summary>
    /// Mirrors the zod <c>eventEnvelopeSchema</c> in packages/event-protocol.
    /// All optional fields stay null when absent; parsing never throws on
    /// missing optional data.
    /// </summary>
    public sealed class EventEnvelopeDto
    {
        public string eventId;
        public int schemaVersion;
        public string type;
        public long sequence;
        public string occurredAt;
        public string organizationId;
        public string workspaceId;
        public string workflowId;
        public string workflowVersionId;
        public string runId;
        public string agentRunId;
        public string toolRunId;
        public string nodeId;
        public string edgeId;
        public string correlationId;
        public string payloadRef;
        public JsonNode meta;

        public bool IsDemoSource;

        public static EventEnvelopeDto FromJson(JsonNode node)
        {
            if (node == null || node.Kind != JsonKind.Object) return null;
            return new EventEnvelopeDto
            {
                eventId = node.Str("eventId"),
                schemaVersion = node.Int("schemaVersion", 1),
                type = node.Str("type"),
                sequence = node.Long("sequence", 0),
                occurredAt = node.Str("occurredAt"),
                organizationId = node.Str("organizationId"),
                workspaceId = node.Str("workspaceId"),
                workflowId = node.Str("workflowId"),
                workflowVersionId = node.Str("workflowVersionId"),
                runId = node.Str("runId"),
                agentRunId = node.Str("agentRunId"),
                toolRunId = node.Str("toolRunId"),
                nodeId = node.Str("nodeId"),
                edgeId = node.Str("edgeId"),
                correlationId = node.Str("correlationId"),
                payloadRef = node.Str("payloadRef"),
                meta = node.Get("meta")
            };
        }

        public static EventEnvelopeDto FromJsonString(string json)
        {
            return JsonNode.TryParse(json, out var node) ? FromJson(node) : null;
        }
    }

    /// <summary>Client → server frames (subscribe/ack/ping/pong), event-protocol.</summary>
    public static class ClientFrames
    {
        public static string Subscribe(IReadOnlyList<string> runIds, IReadOnlyList<string> workspaceIds, long lastAcknowledgedSequence, string resumeToken)
        {
            var frame = JsonNode.Object();
            frame.Set("kind", JsonNode.FromString("subscribe"));
            if (runIds != null && runIds.Count > 0)
            {
                var arr = JsonNode.Array();
                for (int i = 0; i < runIds.Count; i++) arr.Add(JsonNode.FromString(runIds[i]));
                frame.Set("runIds", arr);
            }
            if (workspaceIds != null && workspaceIds.Count > 0)
            {
                var arr = JsonNode.Array();
                for (int i = 0; i < workspaceIds.Count; i++) arr.Add(JsonNode.FromString(workspaceIds[i]));
                frame.Set("workspaceIds", arr);
            }
            if (lastAcknowledgedSequence > 0)
                frame.Set("lastAcknowledgedSequence", JsonNode.FromNumber(lastAcknowledgedSequence));
            if (!string.IsNullOrEmpty(resumeToken))
                frame.Set("resumeToken", JsonNode.FromString(resumeToken));
            return frame.ToString();
        }

        public static string Ack(string runId, long sequence)
        {
            var frame = JsonNode.Object();
            frame.Set("kind", JsonNode.FromString("ack"));
            frame.Set("runId", JsonNode.FromString(runId));
            frame.Set("sequence", JsonNode.FromNumber(sequence));
            return frame.ToString();
        }

        public static string Ping()
        {
            var frame = JsonNode.Object();
            frame.Set("kind", JsonNode.FromString("ping"));
            frame.Set("at", JsonNode.FromString(DateTime.UtcNow.ToString("o")));
            return frame.ToString();
        }

        public static string Pong()
        {
            var frame = JsonNode.Object();
            frame.Set("kind", JsonNode.FromString("pong"));
            frame.Set("at", JsonNode.FromString(DateTime.UtcNow.ToString("o")));
            return frame.ToString();
        }
    }

    public enum ServerFrameKind { Events, Ack, Error, Ping, Pong, Unknown }

    /// <summary>Discriminated server frame (events/ack/error/ping/pong).</summary>
    public sealed class ServerFrameDto
    {
        public ServerFrameKind Kind;
        public IReadOnlyList<EventEnvelopeDto> Events;
        public long AckSequence;
        public string ErrorCode;
        public string ErrorMessage;
        public bool Retryable;

        public static ServerFrameDto FromJson(JsonNode node)
        {
            if (node == null || node.Kind != JsonKind.Object) return null;
            var frame = new ServerFrameDto();
            var kind = node.Str("kind");
            switch (kind)
            {
                case "events":
                    frame.Kind = ServerFrameKind.Events;
                    var events = new List<EventEnvelopeDto>(8);
                    var arr = node.Get("events");
                    if (arr != null && arr.Kind == JsonKind.Array)
                    {
                        for (int i = 0; i < arr.Count; i++)
                        {
                            var envelope = EventEnvelopeDto.FromJson(arr.Child(i));
                            if (envelope != null) events.Add(envelope);
                        }
                    }
                    frame.Events = events;
                    return frame;
                case "ack":
                    frame.Kind = ServerFrameKind.Ack;
                    frame.AckSequence = node.Long("sequence", 0);
                    return frame;
                case "error":
                    frame.Kind = ServerFrameKind.Error;
                    frame.ErrorCode = node.Str("code", "unknown");
                    frame.ErrorMessage = node.Str("message", "");
                    frame.Retryable = node.Bool("retryable", true);
                    return frame;
                case "ping":
                    frame.Kind = ServerFrameKind.Ping;
                    return frame;
                case "pong":
                    frame.Kind = ServerFrameKind.Pong;
                    return frame;
                default:
                    frame.Kind = ServerFrameKind.Unknown;
                    return frame;
            }
        }
    }
}
