using System;
using UnityEngine;

namespace Weft.Animation
{
    /// <summary>The nine documented macro transitions.</summary>
    public enum WeftMacro
    {
        MissionMaterialization,
        AgentAwakening,
        WeaveAssembly,
        ExecutionIgnition,
        BranchFormation,
        Convergence,
        FailureFracture,
        ReplayReconstruction,
        EvaluationResonance
    }

    /// <summary>
    /// Macro transition vocabulary. Environments supply the per-object apply
    /// function (what actually changes); this controller owns the single-flight
    /// scheduling, the reduced-motion collapse, and the duration vocabulary so
    /// choreography stays consistent across environments.
    ///
    /// Macros never run on their own: every call site is an event handler or a
    /// user action, never a polling loop.
    /// </summary>
    public static class MacroTransitions
    {
        public static string Name(WeftMacro macro)
        {
            switch (macro)
            {
                case WeftMacro.MissionMaterialization: return "mission_materialization";
                case WeftMacro.AgentAwakening: return "agent_awakening";
                case WeftMacro.WeaveAssembly: return "weave_assembly";
                case WeftMacro.ExecutionIgnition: return "execution_ignition";
                case WeftMacro.BranchFormation: return "branch_formation";
                case WeftMacro.Convergence: return "convergence";
                case WeftMacro.FailureFracture: return "failure_fracture";
                case WeftMacro.ReplayReconstruction: return "replay_reconstruction";
                case WeftMacro.EvaluationResonance: return "evaluation_resonance";
                default: return "unknown";
            }
        }

        public static TransitionHandle Play(WeftMacro macro, Action<float> apply, Action complete = null)
        {
            float duration;
            Func<float, float> easing;
            switch (macro)
            {
                case WeftMacro.MissionMaterialization:
                case WeftMacro.WeaveAssembly:
                case WeftMacro.ReplayReconstruction:
                    duration = MotionProfile.Major;
                    easing = MicroAnimations.EaseDecelerate;
                    break;
                case WeftMacro.AgentAwakening:
                case WeftMacro.EvaluationResonance:
                    duration = MotionProfile.ObjectPlace;
                    easing = MicroAnimations.EaseSpring;
                    break;
                case WeftMacro.ExecutionIgnition:
                case WeftMacro.BranchFormation:
                case WeftMacro.Convergence:
                    duration = MotionProfile.PanelEnter;
                    easing = MicroAnimations.EaseStandard;
                    break;
                case WeftMacro.FailureFracture:
                    duration = MotionProfile.Major;
                    easing = MicroAnimations.EaseAccelerate;
                    break;
                default:
                    duration = MotionProfile.Micro;
                    easing = MicroAnimations.EaseStandard;
                    break;
            }
            return TransitionController.Play(null, apply, easing, duration, complete);
        }
    }
}
