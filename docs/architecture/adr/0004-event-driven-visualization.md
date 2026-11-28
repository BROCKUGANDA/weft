# ADR 0004 — Spatial visualisation is event-driven; there is no decorative animation

- **Status:** Accepted
- **Date:** 2026-11
- **Deciders:** WEFT platform workstream
- **Applies to:** `apps/weft-spatial`, `packages/event-protocol`

---

## Context

A spatial interface is a place where the temptation to decorate is
strongest. A filament that glows, an agent core that pulses while it
"thinks", a workshop that hums — all of it is easy to build and all of it
lies.

The specific failure is the one this platform exists to prevent: **the
client shows activity the backend did not record.** A user watching THE
THEATRE sees a tool call in flight. They believe the tool was called. It was
not. The system has now told a human something untrue about the state of
their own agent team, and there is no way for them to tell.

The alternative failure is the other extreme: a spatial interface that is
technically honest and useless — a static diagram of a graph, refreshed
manually, showing no sense of flow.

Between those two poles is a design that is both honest and legible: **every
motion is the rendering of a recorded event, and nothing else moves.**

## Decision

**There is no decorative animation in the spatial client. Every visual
change is bound to an event envelope.**

### The rules

1. **Only bound events move objects.** `FilamentRenderer.Bind` looks up
   `VisualStateMapper.TryGetFilament`; if the event type has no filament
   binding, nothing is created. The five event types with no binding —
   `node.skipped`, `payload.created`, `trace.created`,
   `connector.state_changed`, `sync.conflict` — change nothing on screen.
2. **The binding table is shared.** `VISUAL_BINDINGS` in
   `packages/event-protocol/src/index.ts` is the single table. The Unity
   client mirrors it 1:1 in `VisualStateMapper.cs`. The package's own test
   asserts every event type has an entry.
3. **Sequencing is enforced, not assumed.** The client's guard drops
   duplicates and stops at a gap (ADR 0004's companion,
   [workflow-event-protocol.md](../workflow-event-protocol.md) §2).
4. **One synthetic source, always labelled.** `DemoEventSource` is the only
   path that produces events without a backend. Every envelope it produces
   carries `IsDemoSource`, and the UI shows a persistent SIMULATION badge.
5. **Playback freeze freezes the visuals only.** `AppState.VisualPlaybackFrozen`
   zeroes the filament flow speed while the backend keeps advancing, and a
   FROZEN VIEW indicator says so.
6. **Reduced motion collapses duration, not state.** With reduced motion on,
   the transition completes instantly and the object still lands in its final
   state.

### Where the honesty is enforced in code

| Guarantee | Where |
| --- | --- |
| Unbound events change nothing | `FilamentRenderer.Bind` returns early |
| Duplicates are dropped | `AppState.DispatchBatch` |
| Gaps stop the batch | `AppState.DispatchBatch` |
| The visual mapping is 1:1 with the package | `VisualStateMapper.cs`; asserted by `packages/event-protocol/test/protocol.test.ts` |
| The demo source is labelled | `DemoEventSource`, `AppState.SimulationLabelVisible` |
| Frozen view freezes visuals only | `FilamentRenderer.Update` |
| Reduced motion reaches the final state | `TransitionController.Play` |

## Consequences

### Positive

- A user watching THE THEATRE sees the true state of the run. If nothing is
  moving, nothing is happening.
- The trace, the replay chamber and the live view are the same data. A
  replay is not a re-enactment; it is the same events, folded.
- The audit trail and the screen cannot disagree, because both are derived
  from the same envelope stream.
- A future server can add an event type without breaking an old client: the
  old client renders nothing for it.

### Negative

- **The client looks quieter than a decorative one.** A real system has
  gaps, and the gaps are visible. This is the intended effect.
- **Every new visual behaviour needs an event type and a binding.** That is
  the friction the design intends.
- **The performance budget is tied to the event rate.** A run that emits
  thousands of events per second needs a decimation strategy, and WEFT does
  not have one yet.

### Neutral

The motion vocabulary — the nine macro transitions, the four easings, the
six durations — is a *rendering* concern, not a *truth* concern. It may be
rich. It may not be unearned.

## Verification status

**The enforcement mechanisms are implemented. The spatial client has never
been compiled or run.**

- `packages/event-protocol/src/index.ts` defines `VISUAL_BINDINGS` for all
  thirty-one event types; `packages/event-protocol/test/protocol.test.ts`
  asserts the coverage. The test's result was **not** determined here.
- `apps/weft-spatial/Assets/Scripts/Domain/VisualStateMapper.cs` mirrors
  the table. The comment claims the mirror is test-locked by
  `VisualStateMapperTests`; **that test file does not exist in this
  repository** (the Unity test suite is absent).
- `AppState.cs`, `FilamentRenderer.cs`, `DemoEventSource.cs` and
  `TransitionController.cs` were read; their behaviour is described from
  source. **None of it has been executed.**
- The Unity project has no `Assets/Scenes`, no `Assets/StreamingAssets` and
  no test assembly. Nothing in the spatial client has been compiled.
- The claim that the client degrades gracefully on an unknown event type
  rests on reading `VisualStates.Parse`, which returns `Dormant` for an
  unrecognised string.
