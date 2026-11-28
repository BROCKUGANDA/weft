# Animation Specification

Motion in WEFT communicates system behaviour. There is no decorative particle field,
no perpetual panel pulsing and no automatic camera movement that disrupts comfort.

## Micro-animations

| Animation | Trigger | Timing |
| --- | --- | --- |
| Hover / gaze focus | Pointer or gaze enters an object | 90 ms acknowledge, 150 ms settle |
| Pinch / select | Input state change | 90 ms |
| Object pickup / release | Grab transition | 150–230 ms |
| Dragging | Continuous | 1:1 with input, no smoothing lag |
| Connection preview / success / rejection | Gesture result | 150 / 230 / 180 ms |
| Panel docking / open / close | Layout change | 230 / 270 / 220 ms |
| Tab change / menu / toggle | UI state change | 120–180 ms |
| Progress / data arrival / state change | Real event | 150 ms |
| Approval request / error / success / retry | Real event | 180–270 ms |

Durations come from `tokens.json`; reduced-motion profiles collapse them.

## Macro-transitions

| Transition | Driven by |
| --- | --- |
| Mission materialization | A validated mission plan returned by the API |
| Agent awakening | `agent.started` event |
| Weave assembly | `node.entered` / `edge.traversed` events in recorded order |
| Execution ignition | `run.started` event — never before |
| Branch formation | `node.entered` on a parallel branch node |
| Convergence | `join` node completion event |
| Failure fracture | `tool.failed` / `agent.failed` at the precise node |
| Replay reconstruction | Recorded event replay, not an animation file |
| Evaluation resonance | Measured evaluation results becoming available |

All transitions go through `TransitionController`: single-flight, cancellable,
state-preserving. Input is blocked only during unsafe transitions, and the user can
always cancel or return from an optional one.

## Event-to-visual binding

The mapping is defined once in `packages/event-protocol/src/index.ts`
(`VISUAL_BINDINGS`) and mirrored exactly in the Unity `VisualStateMapper`, whose
tests lock every event type. Examples: `agent.started → preparing`,
`tool.started → tool_execution`, `approval.requested → approval filament`,
`run.failed → error filament`.

## Audio and haptics

Procedural clips: agent activation, data arrival, connection, branch, approval
request, completion, warning, error, confirmation, navigation. Spatial audio is used
where supported; captions are provided for every cue. Haptics are used only where
the verified runtime supports them and the effect improves a real interaction.
No required information depends on hearing or feeling anything.
