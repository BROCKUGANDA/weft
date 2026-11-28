/**
 * WEFT glyph asset manifest.
 *
 * The SVG sources live in `assets/<family>/<name>.svg` and are produced by
 * `scripts/generate-glyphs.mjs`. This module exposes the manifest so the web
 * console, the Unity importer and the documentation generator all agree on the
 * exact glyph inventory.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type GlyphFamily = 'agents' | 'workflow' | 'systems' | 'governance' | 'states' | 'navigation';

export interface GlyphManifest {
  viewBox: number;
  strokeWidth: number;
  families: Record<GlyphFamily, string[]>;
  brand: string[];
}

const HERE = dirname(fileURLToPath(import.meta.url));

function loadManifest(): GlyphManifest {
  const path = join(HERE, '..', 'assets', 'manifest.json');
  return JSON.parse(readFileSync(path, 'utf8')) as GlyphManifest;
}

export const manifest: GlyphManifest = loadManifest();

export const GLYPH_FAMILIES = Object.keys(manifest.families) as GlyphFamily[];

export const GLYPH_COUNT = GLYPH_FAMILIES.reduce(
  (total, family) => total + manifest.families[family].length,
  0,
);

/** Every glyph as `family/name`, used by the catalog documentation generator. */
export const ALL_GLYPHS: string[] = GLYPH_FAMILIES.flatMap((family) =>
  manifest.families[family].map((name) => `${family}/${name}`),
);

export function glyphPath(family: GlyphFamily, name: string): string {
  return join(HERE, '..', 'assets', family, `${name}.svg`);
}

export function glyphSvg(family: GlyphFamily, name: string): string {
  return readFileSync(glyphPath(family, name), 'utf8');
}
