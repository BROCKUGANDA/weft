using Weft.Data;

namespace Weft.Domain
{
    /// <summary>Mirrors AGENT_VISUAL_STATES in @weft/shared-types ids.ts.</summary>
    public enum AgentVisualState
    {
        Dormant, Preparing, Thinking, ToolExecution, AwaitingDependency,
        Verification, Success, Warning, Failure, Cancelled
    }

    public static class VisualStates
    {
        public static AgentVisualState Parse(string value)
        {
            switch (value)
            {
                case "dormant": return AgentVisualState.Dormant;
                case "preparing": return AgentVisualState.Preparing;
                case "thinking": return AgentVisualState.Thinking;
                case "tool_execution": return AgentVisualState.ToolExecution;
                case "awaiting_dependency": return AgentVisualState.AwaitingDependency;
                case "verification": return AgentVisualState.Verification;
                case "success": return AgentVisualState.Success;
                case "warning": return AgentVisualState.Warning;
                case "failure": return AgentVisualState.Failure;
                case "cancelled": return AgentVisualState.Cancelled;
                default: return AgentVisualState.Dormant;
            }
        }

        public static string ToWire(AgentVisualState state)
        {
            switch (state)
            {
                case AgentVisualState.Preparing: return "preparing";
                case AgentVisualState.Thinking: return "thinking";
                case AgentVisualState.ToolExecution: return "tool_execution";
                case AgentVisualState.AwaitingDependency: return "awaiting_dependency";
                case AgentVisualState.Verification: return "verification";
                case AgentVisualState.Success: return "success";
                case AgentVisualState.Warning: return "warning";
                case AgentVisualState.Failure: return "failure";
                case AgentVisualState.Cancelled: return "cancelled";
                default: return "dormant";
            }
        }
    }

    /// <summary>Filament vocabulary from VISUAL_BINDINGS.</summary>
    public enum FilamentType { None, Control, Data, Approval, Error, Retry, Result }

    /// <summary>
    /// 1:1 mirror of VISUAL_BINDINGS in packages/event-protocol. The mapping is
    /// locked by VisualStateMapperTests — any drift from the package is a test
    /// failure, not a silent behaviour change.
    /// </summary>
    public static class VisualStateMapper
    {
        public static bool TryGetVisualState(string eventType, out AgentVisualState state)
        {
            switch (eventType)
            {
                case "agent.started": state = AgentVisualState.Preparing; return true;
                case "agent.progress": state = AgentVisualState.Thinking; return true;
                case "agent.completed": state = AgentVisualState.Success; return true;
                case "agent.failed": state = AgentVisualState.Failure; return true;
                case "agent.cancelled": state = AgentVisualState.Cancelled; return true;
                case "tool.started": state = AgentVisualState.ToolExecution; return true;
                case "tool.completed": state = AgentVisualState.Success; return true;
                case "tool.failed": state = AgentVisualState.Failure; return true;
                case "tool.retry": state = AgentVisualState.Warning; return true;
                case "node.entered": state = AgentVisualState.Thinking; return true;
                case "node.exited": state = AgentVisualState.Success; return true;
                case "budget.warning": state = AgentVisualState.Warning; return true;
                case "budget.exceeded": state = AgentVisualState.Failure; return true;
                default: state = AgentVisualState.Dormant; return false;
            }
        }

        public static bool TryGetFilament(string eventType, out FilamentType filament)
        {
            switch (eventType)
            {
                case "run.created":
                case "run.started":
                case "run.planning":
                case "run.paused":
                case "run.resumed":
                case "run.cancelled":
                    filament = FilamentType.Control; return true;
                case "run.completed": filament = FilamentType.Result; return true;
                case "run.failed":
                case "run.expired": filament = FilamentType.Error; return true;
                case "approval.requested":
                case "approval.completed": filament = FilamentType.Approval; return true;
                case "edge.traversed": filament = FilamentType.Data; return true;
                case "policy.blocked": filament = FilamentType.Error; return true;
                default: filament = FilamentType.None; return false;
            }
        }

        /// <summary>
        /// Scope of a bound event: which spatial object receives it.
        /// </summary>
        public static EventScope ScopeOf(string eventType)
        {
            switch (eventType)
            {
                case "agent.started":
                case "agent.progress":
                case "agent.completed":
                case "agent.failed":
                case "agent.cancelled":
                    return EventScope.AgentRun;
                case "tool.started":
                case "tool.completed":
                case "tool.failed":
                case "tool.retry":
                    return EventScope.ToolRun;
                case "run.created":
                case "run.started":
                case "run.planning":
                case "run.paused":
                case "run.resumed":
                case "run.completed":
                case "run.failed":
                case "run.cancelled":
                case "run.expired":
                    return EventScope.Run;
                case "approval.requested":
                case "approval.completed":
                    return EventScope.Approval;
                case "node.entered":
                case "node.exited":
                case "node.skipped":
                    return EventScope.Node;
                case "edge.traversed":
                    return EventScope.Edge;
                default:
                    return EventScope.Platform;
            }
        }
    }

    public enum EventScope { Run, AgentRun, ToolRun, Node, Edge, Approval, Platform }
}
