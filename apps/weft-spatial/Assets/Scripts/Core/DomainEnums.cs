using System;

namespace Weft.Core
{
    /// <summary>Execution levels, mirrored from @weft/shared-types.</summary>
    public enum ExecutionLevel
    {
        Observe = 0,
        Prepare = 1,
        Review = 2,
        Execute = 3
    }

    public enum RunMode { Simulation, Prepared, Authorized }

    public enum RiskClassification { None, Low, Medium, High, Critical }

    public enum WeftRunState
    {
        Queued, Initializing, Planning, Running, WaitingForInput,
        WaitingForApproval, Retrying, Paused, Completed, Failed, Cancelled, Expired
    }

    public static class RunStates
    {
        public static bool IsTerminal(WeftRunState state)
        {
            return state == WeftRunState.Completed
                || state == WeftRunState.Failed
                || state == WeftRunState.Cancelled
                || state == WeftRunState.Expired;
        }

        public static bool IsActive(WeftRunState state)
        {
            return !IsTerminal(state);
        }

        public static WeftRunState Parse(string value)
        {
            switch (value)
            {
                case "queued": return WeftRunState.Queued;
                case "initializing": return WeftRunState.Initializing;
                case "planning": return WeftRunState.Planning;
                case "running": return WeftRunState.Running;
                case "waiting_for_input": return WeftRunState.WaitingForInput;
                case "waiting_for_approval": return WeftRunState.WaitingForApproval;
                case "retrying": return WeftRunState.Retrying;
                case "paused": return WeftRunState.Paused;
                case "completed": return WeftRunState.Completed;
                case "failed": return WeftRunState.Failed;
                case "cancelled": return WeftRunState.Cancelled;
                case "expired": return WeftRunState.Expired;
                default: return WeftRunState.Queued;
            }
        }
    }
}
