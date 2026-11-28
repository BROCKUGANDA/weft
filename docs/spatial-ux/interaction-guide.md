# Spatial Interaction Guide

## Interaction principles

Every interaction must answer: *what does manipulating this in physical space make
possible that a flat panel cannot?* Relationships, dependencies, execution, comparison
and governance belong in space. Long text, tables and forms belong in panels.

## Verified PICO capabilities and fallbacks

The exact PICO Unity SDK release must be confirmed against the official developer
resources before packaging (see `docs/operations/emulator-guide.md`). The client is
built against OpenXR and XR Interaction Toolkit, with a simulated desktop fallback.

| Capability | Primary input | Fallback |
| --- | --- | --- |
| Select | Pinch | Controller trigger / gaze + confirm |
| Move | Grab and move | Controller grip |
| Scale / rotate group | Two-handed manipulation | Controller + modifier |
| Trace path | Point along filament | Inspector selection of the edge |
| Branch | Pull-to-branch in authoring mode | Context action in the inspector |
| Dock panel | Dock gesture | Panel manager menu |
| Expand cluster | Spread / collapse | Toolbar action |
| Inspect | Hold to inspect | Selection opens inspector |
| Gaze confirm | Gaze + confirm (if runtime exposes it) | Controller pointer |

No critical operation depends on an unverified capability. Every gesture has a
controller or menu equivalent, and critical operations require confirmation.

## Input states

Idle, hover/focus, gaze focus, selected, pressed, pinching, dragging, scaling,
rotation, disabled, blocked, processing, error, success. Feedback differs by input
type *and* system state — a selected object is not animated merely for aesthetics.

## Navigation modes

Global workspace, local workspace, agent-focused, group-focused, full-system
overview, timeline, replay, evaluation, inspector. Entering a focused mode saves a
snapshot of the previous workspace (position, zoom, selection, panel layout) and a
breadcrumb is always visible. A return action is always available. Transitions are
smooth, single-flight and cancellable; no disorienting camera snaps.

## Environments

1. **The Loom** — authoring. Central workflow structure; inventory left, inspector
   right, timeline below, identity/status above. Panels are repositionable and
   collapsible, and their spatial relationships persist across environments.
2. **The Foundry** — agent construction. Identity, role, model, instructions, tools,
   permissions, context, memory, limits, evaluation and version history.
3. **The Theatre** — live execution. Cores activate from real events; filaments
   illuminate only on backend events; a FROZEN VIEW badge distinguishes paused
   visualization from paused execution.
4. **The Replay Chamber** — event-based reconstruction; scrub, inspect, localize
   failures, branch into a new run.
5. **The Arena** — comparison of measured evaluation results only.

## Comfort

Panel distance, panel scale, environment scale, motion intensity, transition
intensity, animation speed, text scale, UI/spatial/voice volume, mute, reduced
sound effects, captions, seated/standing layouts. Avoid rapid automatic movement
and forced locomotion.

## Onboarding

Welcome → controls → workspace → guided workflow → manipulate an agent → connect a
tool → create an approval boundary → run a safe example → inspect the trace → enter
the workspace. The tutorial is skippable and replayable, and labels which elements
are simulated.
