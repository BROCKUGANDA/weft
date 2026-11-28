# PICO Emulator Guide

**Status: procedure, not evidence.** Unity and the PICO SDK are not installed in the
authoring environment. Nothing in `apps/weft-spatial` was compiled or run on a device
or emulator. Follow this procedure on a machine with the toolchain and record the
actual outputs.

## 1. Verify the toolchain

1. Read the official Unity support table and setup instructions:
   - https://developer.picoxr.com/resources/?platform=unity
   - https://developer.picoxr.com/document/unity-swan/
   - https://picospaceprogram.com/setup/unity.md
2. Confirm which PICO Unity SDK release supports Unity 6 and OpenXR in the installed
   SDK line. Do **not** use a legacy sample simply because it compiles.
3. Install Unity 6 (the project declares `6000.0.32f1`), the Android build support
   module, and the PICO CLI. Verify with each tool's own `--help` output rather than
   recalled commands:
   - https://developer.picoxr.com/document/pico-cli/

## 2. Promote the SDK dependency

`apps/weft-spatial/Packages/manifest.json` declares the PICO SDK under the custom key
`weftPendingDependencies` with the version token `RELEASE-TO-CONFIRM`. Unity ignores
that key, so the project opens with OpenXR + XR Interaction Toolkit and a simulated
desktop fallback.

After verifying the release:

1. Download the official `.tgz` from the PICO developer portal.
2. Move `com.picoxr.sdk` from `weftPendingDependencies` into `dependencies`, replacing
   the token with the verified release.
3. Run `Weft → Setup → Verify PICO SDK` in Unity. It writes a platform verification
   record only on success.
4. Re-run `Weft → Setup → Apply Weft Project Configuration` and
   `Weft → Setup → Create URP Assets`.

## 3. Generate the scenes

`Assets/Scenes/` contains build instructions, not hand-authored `.unity` YAML. In Unity:

1. `Weft → Build → Generate All Scenes` (creates Boot, Loom, Foundry, Theatre,
   Replay, Arena and Guard with fixed GUIDs).
2. `Weft → Validate → Scenes & Configuration` — zero blockers required.
3. Import TextMeshPro Essentials when prompted.

## 4. Run and capture

1. Play in the editor: the desktop fallback is labelled SIMULATION.
2. `Weft → Build → Build APK`, then `Weft → Build → Install to PICO Emulator`.
3. Launch the off-screen emulator and confirm scene load, input, spatial presentation,
   audio, app lifecycle and log capture.
4. Capture the INCIDENT WEAVE demonstration from the running emulator. Never present
   an AI-generated video as application footage.
5. Save logs, screenshots, the APK hash and the SDK/CLI versions as evidence.

## 5. Known unverified items

Compilation, shader compilation on device, OpenXR loader initialisation, hand and
controller input on hardware, and Shared Space behaviour. Full Space is the reliable
baseline; Shared Space is only enabled where the installed SDK and emulator confirm
support.
