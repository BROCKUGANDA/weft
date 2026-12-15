import type { SVGProps } from 'react';
import { GLYPHS } from './glyphs.generated';
import { captureError } from '@/lib/telemetry';

const warnedUnknownGlyphs = new Set<string>();

export type GlyphName = keyof typeof GLYPHS;

export interface GlyphProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'children'> {  /** `family/name` from the manifest, e.g. `agents/research`, `brand/emblem`. */
  name: GlyphName | string;
  /** Square size in px (viewBox is 32×32). */
  size?: number;
  /** Accessible label; omit for decorative glyphs (rendered aria-hidden). */
  label?: string;
}

/**
 * Inline WEFT glyph. Renders the original SVG markup generated from
 * packages/glyph-assets/assets — stroke uses currentColor so glyphs inherit the
 * text token color and adapt to all three themes.
 */
export function Glyph({ name, size = 16, label, className, ...rest }: GlyphProps) {
  const glyph = GLYPHS[name as GlyphName];
  if (!glyph) {
    // A missing glyph is a development error. In development keep the
    // visible placeholder; in production render an empty aria-hidden span
    // and report once per name (never crash the shell).
    if (process.env.NODE_ENV === 'development') {
      return (
        <span
          role={label ? 'img' : undefined}
          aria-label={label}
          aria-hidden={label ? undefined : true}
          className={`inline-flex shrink-0 items-center justify-center font-mono text-text-tertiary ${className ?? ''}`}
          style={{ width: size, height: size, fontSize: size * 0.5 }}
          title={`missing glyph: ${name}`}
        >
          ∅
        </span>
      );
    }
    if (!warnedUnknownGlyphs.has(name)) {
      warnedUnknownGlyphs.add(name);
      captureError(new Error(`unknown glyph: ${name}`), { group: 'glyph' });
    }
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 ${className ?? ''}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 align-[-0.15em] ${className ?? ''}`}
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      focusable="false"
      // Static, generated, reviewed SVG inner markup from the glyph package —
      // never user input.
      dangerouslySetInnerHTML={{ __html: glyph.content }}
      {...rest}
    />
  );
}

export { GLYPHS, GLYPH_KEYS } from './glyphs.generated';
