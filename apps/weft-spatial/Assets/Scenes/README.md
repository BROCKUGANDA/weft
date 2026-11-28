# Scenes — generated, not committed

The `.unity` scene files are **built programmatically** by the editor script
`Assets/Scripts/Editor/SceneBuilder.cs` (`Weft → Build → Generate All Scenes`).
Hand-authoring Unity scene YAML is error-prone and would drift from the code;
generating the scenes is the reproducible, reviewable approach.

After generating, scenes land here with deterministic GUIDs (see
`WeftSceneGuids.cs`) so `ProjectSettings/EditorBuildSettings.asset` resolves.

## Exact build instructions per scene

Each scene is `EditorSceneManager.NewScene(EmptyScene, Single)` plus:

### Boot.unity
1. `[WeftApp]` — `WeftApp` component (bootstrap, runs the 10 boot stages).
2. `BootSequence` — `BootSequence` component (stage pills, SIMULATION badge).
3. `CameraRig` — `CameraRig` component; child `HeadCamera` (Camera + AudioListener)
   at local (0, 1.6, 0), solid-color clear `#07090D`, near 0.02, stereo both eyes.
4. `KeyLight` — directional light, intensity 1.1, soft shadows.
5. `Ground` — plane scaled (3,1,3) with `Weft/ObsidianGlass` material.

### Loom.unity
Environment shell + `LoomEnvironment` (graph weave, navigation, breadcrumbs).

### Foundry.unity
Environment shell + `FoundryEnvironment` (agent core rings, inspector).

### Theatre.unity
Environment shell + `TheatreEnvironment` (execution animator, filaments, prism,
result marker, fracture surface, run controls, approval queue, status pills).

### Replay.unity
Environment shell + `ReplayChamber` (scrubber + event-folded reconstruction +
branch runner).

### Arena.unity
Environment shell + `ArenaEnvironment` (measured-only score matrix).

### Guard.unity
Environment shell + `GuardEnvironment` (approval gates + isolated emergency stop).

### Environment shell (all non-boot scenes)
1. `CameraRig` — `CameraRig`; child `HeadCamera` (Camera + AudioListener) at
   local (0, 1.6, 2.4), solid `#07090D`, near 0.02, stereo both.
2. `KeyLight` — directional, intensity 1.0, soft shadows.
3. Environment root GameObject with the environment component.

## Manual rebuild from scratch

If you delete the scenes, regenerate them:

```
Unity: Weft → Build → Generate All Scenes
       Weft → Validate/Scenes & Configuration   (must report no blockers)
```

Do **not** hand-edit the generated scenes for content changes — extend
`SceneBuilder` instead, so the scenes stay reproducible from source control.
