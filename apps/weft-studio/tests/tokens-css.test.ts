import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

// Vitest runs from the app root, so cwd is apps/weft-studio.
const APP_ROOT = process.cwd();

describe('tokens CSS generation (sync-tokens.mjs)', () => {
  it('emits every theme as a data-theme block with token variables', async () => {
    const { generateAll } = await import('../../scripts/sync-tokens.mjs');
    generateAll();
    const css = readFileSync(resolve(APP_ROOT, 'src/app/tokens.css'), 'utf8');

    for (const theme of ['obsidian-loom', 'porcelain-studio', 'nocturne-contrast']) {
      expect(css).toContain(`[data-theme='${theme}']`);
    }
    // Theme surface variables exist; this file is the only generated color source.
    expect(css).toContain('--weft-background');
    expect(css).toContain('--weft-surface');
    expect(css).toContain('--weft-text-primary');
    expect(css).toContain('--weft-accent');
    // Foundation + typography + motion scales emitted.
    expect(css).toContain('--weft-foundation-ink-1000');
    expect(css).toContain('--weft-type-heading-1-size');
    expect(css).toContain('--weft-duration-panel-enter');
    expect(css).toContain('--weft-ease-standard');
    // Default theme fallback for pre-hydration.
    expect(css).toContain(':root:not([data-theme])');
  });

  it('generates the glyph registry from the manifest (55 glyphs)', async () => {
    const { generateAll } = await import('../../scripts/sync-tokens.mjs');
    const result = generateAll();
    expect(result.glyphCount).toBe(55);
    const registry = readFileSync(resolve(APP_ROOT, 'src/components/glyph/glyphs.generated.ts'), 'utf8');
    expect(registry).toContain("'agents/research'");
    expect(registry).toContain("'navigation/guard'");
    expect(registry).toContain("'brand/emblem'");
    // Count entries: every manifest glyph plus brand marks must be present.
    const matches = registry.match(/': \{ key: '/g) ?? [];
    expect(matches.length).toBe(55);
  });
});
