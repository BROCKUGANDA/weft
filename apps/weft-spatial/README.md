# WEFT Spatial — PICO OS 6 / Unity 6 client

The spatial client for the WEFT agentic-operations platform. It renders live
workflow runs as spatial environments (Loom, Foundry, Theatre, Replay, Arena,
Guard) driven **exclusively** by real `EventEnvelope` streams from the WEFT
backend. There is no canned animation: every filament, agent state change and
macro transition is bound to an event from `@weft/event-protocol`.

> **Verification status of this repository (honest disclosure)**
>
> This project was authored in an environment **without Unity installed**.
> Nothing here has been compiled, executed, or rendered. All C# code and
> shaders are written to be compile-clean by inspection against the pinned
> package set, and the assembly definitions reference only packages the
> manifest actually requests. The PICO SDK integration and the PICO emulator
> run are **unverified** — see [PICO SDK verification](#pico-sdk-verification-required-before-first-build)
> before attempting a build. The scene `.unity` files are not shipped; they
> are generated deterministically by an editor script (see
> [Scenes](#scenes-generated-deterministically)).

---

## 1. Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| Unity | 6000.0.x (Unity 6 LTS) | `ProjectSettings/ProjectVersion.txt` pins the major; any 6000.0 patch opens |
| PICO headset / emulator | PICO OS 6+ | Emulator optional for editor development |
| OpenXR plugin | `com.unity.xr.openxr` | Pinned in `Packages/manifest.json` |
| XR Interaction Toolkit | 3.x | Interaction layers, haptics; Weft also ships a controller-independent fallback stack |
| PICO Unity Integration SDK | **RELEASE-TO-CONFIRM** | See below — never guessed, must be confirmed against the PICO developer portal |
| WEFT backend | `services/api` + `services/event-gateway` | Or `WEFT_DEMO_MODE=1` for the explicitly-labelled offline demo |

## 2. Setup (first open)

1. Add the project in Unity Hub (`Add project from disk` → `apps/weft-spatial`).
   Unity 6 regenerates `Library/` and `Packages/packages-lock.json`. The lock
   file is intentionally **not** committed — Unity must generate it from your
   machine's resolved package set; fabricating one would pin wrong hashes.
2. If Unity offers to upgrade/normalize hand-seeded `ProjectSettings` assets
   (see [Seeded settings files](#seeded-settings-files)), accept.
3. Import **TMP Essentials** when prompted (`Window → TextMeshPro → Import
   TMP Essential Resources`). `WeftSceneValidator` checks this and reports a
   blocking issue if missing.
4. Run menu **`Weft → Setup → Apply Weft Project Configuration`**. This editor
   script applies, in order: XR Plug-in Management + OpenXR loader for the
   Android build target, the Weft layer/tag set, the URP quality tiers, and
   the seven scenes into Build Settings.
5. Run menu **`Weft → Build → Generate All Scenes`**. This creates
   `Assets/Scenes/{Boot,Loom,Foundry,Theatre,Replay,Arena,Guard}.unity`
   programmatically with deterministic GUIDs (matching
   `Assets/Scripts/Editor/WeftSceneGuids.cs`), then registers them in Build
   Settings.
6. Enter Play Mode in the editor to run the Boot scene. Without a backend the
   app shows the connectivity state and an explicit **SIMULATION MODE**
   banner; demo data is streamed from `Assets/StreamingAssets/demo-mission.json`
   through the *same* `EventEnvelope` pipeline as production events (clearly
   labelled — it is the only place synthetic events exist, and they are marked
   `source: "streaming-assets-demo"`).

## 3. PICO SDK verification (required before first build)

**Status: `RELEASE-TO-CONFIRM`.** The exact PICO Unity Integration SDK
release compatible with Unity 6000.0.x + OpenXR 1.x **must be confirmed by a
human against the PICO developer portal**. This repo deliberately does *not*
pin a guessed version: an unresolvable package in `dependencies` would break
first open for everyone, so the pending entry lives under the
`weftPendingDependencies` custom key in `Packages/manifest.json` (ignored by
Unity's resolver until promoted).

Verification procedure:

1. Open <https://developer.picoxr.com/resources/?platform=unity> and sign in.
2. Under *Unity Integration SDK*, find the latest **stable** release whose
   release notes state compatibility with **Unity 6 (6000.0)** and note its
   exact version string (format `x.y.z`) and distribution channel
   (`.tgz` tarball and/or scoped registry).
3. Cross-check against the PICO *Unity Integration SDK* changelog that the
   release supports **OpenXR 1.12+** and **Unity 6000.0**, and that the
   `com.picoxr.sdk` package identifier matches the tarball's
   `package.json`.
4. Download the `.tgz` into `Packages/vendor/` (git-ignored), then promote
   the manifest entry: move
   `"com.picoxr.sdk": "file:vendor/picoxr-sdk-<version>.tgz"` from
   `weftPendingDependencies` into `dependencies`.
5. Open Unity, confirm **no** package-resolution errors, then run
   `Weft → Setup → Verify PICO SDK` (in `WeftBuildPipeline`). It checks:
   - `PICO XR` loader listed under XR Plug-in Management (Android target),
   - `PxrHand`/PICO input settings present,
   - no compile errors in the PICO assembly,
   - and prints a one-line **verified** marker with the SDK version into
     `Assets/StreamingAssets/platform-verification.json` for the boot log.
6. Only after step 5 succeeds, enable PICO-specific paths in
   `Weft.Core.PicoPlatformAdapter` (it auto-detects at runtime and degrades to
   the desktop-simulated rig otherwise — the app **never** hard-requires the
   PICO package to run in-editor).

### Build & run on the PICO emulator

The PICO Developer Emulator is an Android device; builds reach it over ADB.
`WeftBuildPipeline.BuildForPicoEmulator()` performs:

1. Gradle build for Android (ARM64, IL2CPP, OpenXR, `Android 7.1+` API
   configured by the Setup menu).
2. Locates `adb` (PICO emulator ships one; override with `WEFT_ADB_PATH`).
3. `adb install -r Weft-Spatial.apk`.
4. `adb shell am start -n com.weft.spatial/com.unity3d.player.UnityPlayerActivity`.

The **PICO CLI** path (`pico build`, `pico emulator install`) is *named but
not verified*: wire it in `WeftBuildPipeline.PicoCliInvocation` once the CLI
is installed and its command set confirmed against
<https://developer.picoxr.com/document/unity/emulator/>. Every CLI invocation
is logged to `Library/Logs/Weft/build.log` so the first real run can be
audited.

## 4. Architecture

```
EventEnvelope (backend, sequenced)
   └─ EventStreamClient (WS /api/v1/stream, resume from lastAcknowledgedSequence)
        └─ ExecutionEventBus (main-thread dispatch)
             ├─ VisualStateMapper        (event type → agent visual state / filament)
             ├─ Theatre/ExecutionAnimator (applies states to pooled objects)
             ├─ Replay/ReplayReconstructor (folds events into state @ sequence k)
             └─ Trace Explorer (event ↔ spatial object highlight)
```

Rules encoded from `@weft/event-protocol`:

- Events are immutable and strictly sequenced per run. Duplicates are dropped,
  gaps trigger a resubscribe with `lastAcknowledgedSequence` (never a fake fill).
- `VISUAL_BINDINGS` is mirrored 1:1 in `Weft.Domain.VisualStateMapper` and is
  test-locked (`VisualStateMapperTests`).
- The renderer never invents activity. The only synthetic source is
  `demo-mission.json`, surfaced with a persistent **SIMULATION** badge.
- Pausing playback freezes *visuals only*; a **FROZEN VIEW** pill shows the
  live backend state keeps advancing underneath.

### Environments

| Scene | Purpose | Key objects |
| --- | --- | --- |
| **Loom** | Mission graph workspace | Weave assembly of the workflow graph, navigation modes |
| **Foundry** | Agent authoring | Agent cores with awakening sequence, inspector panel |
| **Theatre** | Live execution | Filaments (control/data/approval/error/retry/result), run controls, approval queue |
| **Replay** | Post-run reconstruction | Scrubber reconstructs state from recorded events; branch runner |
| **Arena** | Evaluation comparison | Measured-only score matrix (no fabricated numbers) |
| **Guard** | Governance | Approval gates, emergency stop with deliberate confirmation surface |

### Spatial navigation modes

`global · local · agent · group · overview · timeline · replay · evaluation · inspector`
Each mode snapshots and restores camera/workspace state, exposes a breadcrumb
trail (`SpatialBreadcrumb`), and transitions are smooth and cancellable — no
camera snaps. State preservation is covered by a play-mode test.

### Interaction

Gestures (grab, pinch-select, two-hand scale, trace, pull-to-branch) all have
controller-button equivalents via `ControllerFallback` +
`InputStateMachine` (`idle/hover/gaze/selected/pressed/pinching/dragging/
scaling/rotation/disabled/blocked/processing/error/success`).

### Accessibility

Reduced motion (`MotionProfile`), scalable text bound to viewing distance,
color-independent status (glyph + shape + label, never color alone), seated /
standing layouts, haptic + caption for every audio cue (`Haptics`,
`SpatialAudio` with caption text).

## 5. Design tokens & glyphs

- `Assets/StreamingAssets/design-tokens.json` is copied verbatim from
  `packages/design-tokens/src/tokens.json`. `DesignTokenImporter` loads and
  applies it at runtime (colors, type scale, motion durations, materials,
  spatial defaults, agent identity colors). The editor twin
  (`WeftDesignTokenImporterWindow`) can push the same tokens into project
  assets.
- `Assets/StreamingAssets/glyph-manifest.json` mirrors
  `packages/glyph-assets/assets/manifest.json` (53 glyphs + emblem/monogram).
  SVG sources ship under `Assets/StreamingAssets/glyphs/**` (the single
  in-project copy; canonical originals live in `@weft/glyph-assets`),
  synced from `@weft/glyph-assets` (original to WEFT — no third-party icon
  set). `GlyphSprite` rasterizes the stroke-only SVG subset at runtime into
  sprites/texels via a dependency-free vector rasterizer (no SVG-importer
  package needed); `WeftGlyphImporterWindow` can pre-bake atlases for build.

## 6. Boot sequence (10 stages)

| # | Stage id | Reports |
| --- | --- | --- |
| 1 | `runtime` | XR/graphics capability probe, desktop-sim fallback decision |
| 2 | `tokens` | Design token parse + version |
| 3 | `theme` | Active theme applied (default `obsidian-loom`) |
| 4 | `materials` | 7-material library compiled against URP shaders |
| 5 | `glyphs` | 53-glyph rasterization + brand marks |
| 6 | `audio` | Procedural audio bank synthesis |
| 7 | `store` | Local cache open |
| 8 | `api` | `GET /api/v1/platform/health` with correlation id |
| 9 | `stream` | `/api/v1/stream` subscribe (resume from last ack) |
| 10 | `scenes` | First environment materialized (Loom) |

Each stage reports a real state (`pending/running/success/warning/failed`).
Failure raises the recovery screen with the diagnostic reference (stage id +
`WEFT-*-###` code + correlation id) and a **Retry** action. In demo mode the
label changes to **SIMULATION MODE — offline demo data**.

## 7. Seeded settings files

`ProjectSettings/*.asset` files in this repo are minimal hand-authored seeds
(structurally valid YAML). Unity normalizes them on first open; the Setup menu
re-applies the Weft-specific values afterwards. `Packages/packages-lock.json`
is intentionally absent — Unity regenerates it.

## 8. Known constraints & gaps

- **PICO SDK / emulator run unverified** (see §3). The desktop-simulated rig
  is the default until the SDK release is confirmed.
- Scene `.unity` files are generated, not committed (§2 step 5).
- Shaders are hand-written URP HLSL; they assume *Depth Texture* enabled for
  depth-fade (Setup menu enables it). They have not been compiled on-device.
- `Json.cs` is a dependency-free parser/writer mirroring the shared-type
  contracts: Unity's .NET profile ships no `System.Text.Json`, and external
  DLLs were not an option in this environment. Type mapping is test-locked.
- Replay *branching* posts to the live API; without a backend the button is
  disabled with an explanation (never silently no-ops).
- Arena renders **measured** evaluation comparisons only; empty data shows
  `EmptyState`, not placeholder bars.

## 9. Controls (PICO 4 controller / desktop fallback)

| Action | Controller | Desktop fallback |
| --- | --- | --- |
| Grab object | Grip hold | Left-mouse drag on object |
| Pinch select | Trigger pinch | Right-mouse click |
| Two-hand scale | Both grips + move | `Shift` + scroll |
| Trace gesture | Thumbstroke on touchpad | `T` + mouse trail |
| Pull to branch | Grip + pull back | `B` on selected checkpoint |
| Mode navigation | Thumbstick push | Arrow keys / `Tab` cycle |
| Back / breadcrumb | `Y` hold | `Esc` |
| Emergency stop | Guard → dedicated control | `G` then confirm in-surface |