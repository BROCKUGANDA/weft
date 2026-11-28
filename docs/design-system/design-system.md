# WEFT Design System — Obsidian Loom

The design system is defined by `packages/design-tokens/src/tokens.json`. That file is
the single source of truth for every client. Web consumes it through
`apps/weft-studio/scripts/sync-tokens.mjs`; Unity consumes it through
`Assets/StreamingAssets/design-tokens.json` and `DesignTokenImporter`.

## Foundations

Three themes are complete and switchable at runtime:

| Theme | Intent | Background | Accent |
| --- | --- | --- | --- |
| `obsidian-loom` | Default dark instrument | `#07090D` | `#65E4D1` |
| `porcelain-studio` | Light editing and reading | `#F0EEE8` | `#1C7F72` |
| `nocturne-contrast` | High-contrast accessibility | `#000000` | `#7BFFE9` |

Semantic tokens: `background`, `surface`, `surfaceRaised`, `surfaceOverlay`, `border`,
`borderStrong`, `textPrimary`, `textSecondary`, `textTertiary`, `accent`,
`accentSecondary`, `success`, `warning`, `critical`, `unknown`, `pending`, `blocked`,
`offline`, `selection`, `panelOpacity`, `motionIntensity`, `bloomIntensity`.

Colour rules:

1. Colour reinforces meaning; never use all accents at once.
2. Status is always glyph + text + colour, never colour alone.
3. Agent identity colours are distinct from operational status colours.
4. Text remains readable on translucent panels (panel opacity is capped per theme).
5. High-luminance accents are reserved for important activity.

## Typography

| Token | Family | Size (px at 1×) | Weight |
| --- | --- | --- | --- |
| `display-xl` | Space Grotesk | 44 | 700 |
| `display-l` | Space Grotesk | 34 | 700 |
| `heading-1` | Space Grotesk | 26 | 600 |
| `heading-2` | Space Grotesk | 21 | 600 |
| `heading-3` | Space Grotesk | 17 | 600 |
| `body-large` | Inter | 16 | 400 |
| `body` | Inter | 14 | 400 |
| `body-small` | Inter | 12.5 | 400 |
| `caption` | Inter | 11 | 500 |
| `micro-label` | Inter | 9.5 | 600 |
| `coordinate` | IBM Plex Mono | 12 | 400 |
| `diagnostic` | IBM Plex Mono | 11.5 | 400 |

XR panels multiply the type scale by `spatial.textScale` and account for viewing
distance; desktop-sized text is never reproduced at a 1 m viewing distance.

## Motion

Token durations: acknowledge 90 ms, micro 150 ms, panel move 230 ms, panel enter
270 ms, object place 330 ms, major transition 600 ms. Easings: standard, decelerate,
accelerate, spring. Reduced-motion profiles collapse durations to near-zero and
remove non-essential transforms while preserving state changes.

## Materials

| Material | Use | Opacity | Roughness | Metallic | Emission |
| --- | --- | --- | --- | --- | --- |
| Obsidian Glass | Major workspace panels | 0.72 | 0.18 | 0.05 | — |
| Smoked Crystal | Selected objects and inspectors | 0.90 | 0.06 | 0.15 | — |
| Brushed Titanium | Primary physical controls | 1.0 | 0.42 | 0.92 | — |
| Fiber Light | Connections and live execution | 1.0 | 0.20 | 0 | 2.4 |
| Ceramic Pearl | Important informational objects | 1.0 | 0.55 | 0.02 | — |
| Holographic Mesh | Transient visualizations only | 0.35 | 0.90 | 0 | 0.8 |
| Warning Fracture | Failures and broken dependencies | 0.90 | 0.70 | 0.05 | 1.2 |

Shaders implement controlled fresnel, edge lighting, depth fade, surface noise and
animated displacement. Not every surface is transparent or emissive; visual
hierarchy depends on contrast between materials.

## Component state matrix

Every component defines the same states: default, hover/focus, selected, pressed,
disabled, processing, error, success. Each state also declares accessibility
behaviour, keyboard/controller behaviour, motion behaviour and responsive behaviour.
The concrete components are:

- **Panels**: Spatial Panel, Glass Panel, Dock Panel, Context Drawer, Modal,
  Confirmation Surface, Notification Rail.
- **Controls**: Spatial Toolbar, Navigation Orb, WeftButton, WeftToggle, WeftSlider,
  Progress Ring, Cost Meter.
- **Spatial objects**: Agent Core, Tool Instrument, Connection Filament, Data Prism,
  Approval Gate, Memory Capsule, Workflow Cluster, Result Marker, Fracture Effect.
- **Data display**: Execution Timeline, Timeline View, Status Pill, Data Table,
  Trace swim lanes, Score Matrix.
- **Feedback**: Toast, Empty State, Skeleton Loader, Error Boundary, Caption Bar.

## Empty states

Each empty state has a purpose-specific glyph, an explanation, a primary next action
and an optional alternative. There is no shared generic empty icon. Contexts: no
workspaces, no agents, no tools, no connectors, no missions, no workflows, no runs,
no evaluations, no saved memory, no pending approvals, no collaborators, no notifications.

## Verification status

The token files, glyph assets and web stylesheet generation are verified locally.
Unity material and shader appearance has **not** been verified in the PICO emulator;
it requires the real SDK and device/emulator run documented in
`docs/operations/emulator-guide.md`.
