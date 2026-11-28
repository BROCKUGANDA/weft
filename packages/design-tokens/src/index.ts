/**
 * Typed access to the WEFT design tokens.
 *
 * The JSON file is the source of truth; this module exposes it with types and
 * provides helpers for emitting CSS custom properties and Unity-friendly
 * flat structures so the spatial client and the web console never drift.
 */

import tokens from './tokens.json' with { type: 'json' };

export type ThemeName = 'obsidian-loom' | 'porcelain-studio' | 'nocturne-contrast';

export const THEME_NAMES: ThemeName[] = ['obsidian-loom', 'porcelain-studio', 'nocturne-contrast'];

export type FoundationToken = keyof typeof tokens.foundation;
export type ThemeToken = keyof (typeof tokens.themes)['obsidian-loom'];

export const foundation = tokens.foundation;
export const themes = tokens.themes;
export const typography = tokens.typography;
export const space = tokens.space;
export const radius = tokens.radius;
export const motion = tokens.motion;
export const spatial = tokens.spatial;
export const materials = tokens.materials;
export const agentIdentityColors = tokens.agentIdentityColors;

export const DEFAULT_THEME: ThemeName = 'obsidian-loom';

/** CSS custom properties for a theme, e.g. `--weft-surface`. */
export function themeCssVariables(theme: ThemeName): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(themes[theme])) {
    vars[`--weft-${kebab(key)}`] = String(value);
  }
  return vars;
}

/** Full stylesheet fragment: foundation + the selected theme. */
export function themeStylesheet(theme: ThemeName = DEFAULT_THEME): string {
  const lines: string[] = [];
  lines.push(':root {');
  for (const [key, value] of Object.entries(foundation)) {
    lines.push(`  --weft-foundation-${kebab(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(themeCssVariables(theme))) {
    lines.push(`  ${key}: ${value};`);
  }
  lines.push('}');
  return lines.join('\n');
}

function kebab(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Flat structure consumed by the Unity design-token importer: one file of
 * `token -> value` pairs per theme, plus a material table.
 */
export interface UnityTokenFile {
  theme: ThemeName;
  colors: Record<string, string>;
  scale: Record<string, number>;
  motion: Record<string, number>;
  spatial: Record<string, number>;
  materials: Array<{
    name: string;
    base: string;
    opacity: number;
    roughness: number;
    metallic: number;
    fresnel: number;
    emissive?: number;
  }>;
}

export function toUnityTokens(theme: ThemeName = DEFAULT_THEME): UnityTokenFile {
  const t = themes[theme];
  const colors: Record<string, string> = {};
  for (const [key, value] of Object.entries(t)) {
    if (typeof value === 'string' && value.startsWith('#')) colors[key] = value;
  }
  const scale: Record<string, number> = {};
  for (const [key, value] of Object.entries(typography.scale)) {
    scale[`type-${key}`] = value.size;
  }
  const motionScale: Record<string, number> = {};
  for (const [key, value] of Object.entries(motion.durations)) motionScale[key] = value;

  return {
    theme,
    colors,
    scale,
    motion: motionScale,
    spatial: { ...spatial },
    materials: Object.entries(materials).map(([name, m]) => ({
      name,
      base: m.base,
      opacity: m.opacity,
      roughness: m.roughness,
      metallic: m.metallic,
      fresnel: m.fresnel,
      emissive: (m as { emissive?: number }).emissive ?? 0,
    })),
  };
}
