#!/usr/bin/env node
/**
 * WEFT glyph generator.
 *
 * The WEFT glyph language is original geometry built on a 32-unit viewBox with
 * a 48-unit detail grid, a 1.75-unit stroke and round precision-cut terminals.
 * Every glyph is authored here as a composition of primitives so the family
 * stays optically consistent; no third-party icon set is used or referenced.
 *
 * Output: assets/<family>/<name>.svg plus assets/manifest.json.
 */

import { mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'assets');

const VIEWBOX = 32;
const STROKE = 1.75;

/** Primitive helpers: every glyph is composed from these. */
const P = {
  line: (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}"/>`,
  poly: (points, close = true) =>
    `<path d="M${points.map(([x, y]) => `${x} ${y}`).join('L')}${close ? 'Z' : ''}"/>`,
  circle: (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`,
  arc: (cx, cy, r, a0, a1) => {
    const rad = (a) => (a * Math.PI) / 180;
    const x0 = cx + r * Math.cos(rad(a0));
    const y0 = cy + r * Math.sin(rad(a0));
    const x1 = cx + r * Math.cos(rad(a1));
    const y1 = cy + r * Math.sin(rad(a1));
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    const sweep = a1 > a0 ? 1 : 0;
    return `<path d="M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}"/>`;
  },
  /** Polyline through a set of points. */
  path: (points) => `<path d="M${points.map(([x, y]) => `${x} ${y}`).join('L')}"/>`,
};

/** Regular polygon points. */
function ngon(cx, cy, r, sides, rotation = -90) {
  const out = [];
  for (let i = 0; i < sides; i++) {
    const a = ((rotation + (360 / sides) * i) * Math.PI) / 180;
    out.push([+(cx + r * Math.cos(a)).toFixed(2), +(cy + r * Math.sin(a)).toFixed(2)]);
  }
  return out;
}

/** A concentric "core" motif used by agent-family glyphs. */
function core(cx = 16, cy = 16, r = 4) {
  return [P.circle(cx, cy, r), P.circle(cx, cy, r + 4.5)];
}

const glyphs = {
  // ---------------------------------------------------------------- agents
  agents: {
    research: [P.circle(16, 16, 3), P.arc(16, 16, 9.5, -60, 200), P.arc(16, 16, 9.5, 130, 330), P.line(16, 6.5, 16, 9), P.line(16, 23, 16, 25.5)],
    analysis: [P.poly(ngon(16, 16, 11, 6)), P.line(8, 20, 16, 16), P.line(16, 16, 24, 11), P.circle(16, 16, 2.2)],
    verification: [P.poly([[8, 17], [14, 23], [24, 10]]), P.arc(16, 16, 12, 140, 400)],
    planning: [P.poly(ngon(16, 16, 11, 3)), P.circle(16, 16, 2.6), P.line(16, 16, 25, 9)],
    monitoring: [P.arc(16, 17, 10, 0, 360), P.line(16, 17, 21, 10), P.line(16, 5, 16, 8), P.line(5, 17, 8, 17), P.line(24, 17, 27, 17)],
    security: [P.poly([[16, 4], [27, 9], [27, 17], [16, 28], [5, 17], [5, 9]], false), P.circle(16, 15, 3.4), P.line(16, 11.6, 16, 18.4)],
    extraction: [P.poly([[7, 10], [25, 10], [21, 26], [11, 26]]), P.line(11, 15, 21, 15), P.line(11, 20, 18, 20)],
    synthesis: [P.line(6, 16, 26, 16), P.circle(10, 16, 3.6), P.circle(16, 16, 3.6), P.circle(22, 16, 3.6)],
  },

  // -------------------------------------------------------------- workflow
  workflow: {
    trigger: [P.circle(16, 16, 8), P.line(16, 3.5, 16, 8), P.line(16, 24, 16, 28.5), P.line(3.5, 16, 8, 16), P.line(24, 16, 28.5, 16)],
    branch: [P.line(6, 16, 16, 16), P.path([[16, 16], [22, 9], [28, 9]]), P.path([[16, 16], [22, 23], [28, 23]]), P.circle(16, 16, 2.4)],
    merge: [P.line(26, 9, 16, 9), P.line(26, 23, 16, 23), P.line(6, 16, 16, 16), P.path([[16, 9], [16, 23]]), P.circle(6, 16, 2.4)],
    sequence: [P.circle(8, 16, 3), P.circle(16, 16, 3), P.circle(24, 16, 3), P.line(11, 16, 13, 16), P.line(19, 16, 21, 16)],
    parallel: [P.line(6, 6, 6, 26), P.line(16, 6, 16, 26), P.line(26, 6, 26, 26), P.line(6, 16, 26, 16)],
    retry: [P.arc(16, 16, 10, 40, 320), P.poly([[20, 5], [26, 8], [22, 14]])],
    delay: [P.circle(16, 17, 10), P.line(16, 17, 16, 10), P.line(16, 17, 21, 19), P.line(12, 4, 20, 4)],
    transform: [P.poly([[5, 10], [14, 10]]), P.poly([[18, 10], [27, 10], [27, 22], [18, 22]]), P.poly([[5, 22], [14, 22]]), P.line(14, 10, 18, 10), P.line(14, 22, 18, 22), P.line(11, 7, 21, 25)],
    condition: [P.poly(ngon(16, 16, 11, 3)), P.path([[11, 20], [16, 12], [21, 20]])],
    termination: [P.circle(16, 16, 9), P.line(10, 10, 22, 22)],
  },

  // --------------------------------------------------------------- systems
  systems: {
    model: [P.poly(ngon(16, 16, 11, 3)), P.poly(ngon(16, 16, 5.5, 3)), P.line(16, 5, 16, 10.5), P.line(16, 21.5, 16, 27)],
    memory: [P.circle(16, 16, 8), P.circle(16, 16, 3.6), P.arc(16, 16, 11, 200, 340)],
    context: [P.circle(16, 16, 5), P.arc(16, 16, 11, -60, 60), P.arc(16, 16, 11, 120, 240)],
    tool: [P.poly([[8, 26], [8, 18], [18, 8], [24, 14], [14, 24], [14, 24]]), P.circle(22, 10, 2.4)],
    connector: [P.poly(ngon(16, 16, 10, 3)), P.circle(16, 16, 4)],
    database: [P.arc(16, 9, 9, 0, 360), P.path([[7, 9], [7, 23]]), P.path([[25, 9], [25, 23]]), P.arc(16, 23, 9, 0, 180)],
    api: [P.poly([[7, 5], [25, 5], [25, 13], [16, 16], [25, 19], [25, 27], [7, 27], [7, 19], [16, 16], [7, 13]]), P.line(16, 16, 16, 27)],
    file: [P.poly([[8, 4], [19, 4], [24, 9], [24, 28], [8, 28]]), P.poly([[19, 4], [19, 9], [24, 9]]), P.line(12, 16, 20, 16), P.line(12, 21, 18, 21)],
    webhook: [P.arc(16, 16, 10, 0, 360), P.circle(16, 16, 3.4), P.line(16, 6, 16, 2.5), P.line(6.5, 10.5, 3.5, 8), P.line(25.5, 10.5, 28.5, 8)],
  },

  // ------------------------------------------------------------ governance
  governance: {
    approval: [P.poly([[8, 14], [14, 20], [24, 8]]), P.poly([[6, 22], [26, 22]]), P.circle(16, 12, 10.5)],
    permission: [P.circle(16, 16, 10.5), P.path([[10, 20], [16, 8], [22, 20]]), P.line(12.5, 16, 19.5, 16)],
    lock: [P.poly([[8, 15], [24, 15], [24, 27], [8, 27]]), P.arc(16, 15, 6, 180, 360), P.line(16, 20, 16, 23)],
    restricted: [P.circle(16, 16, 10.5), P.line(9.5, 9.5, 22.5, 22.5)],
    audit: [P.poly([[7, 4], [20, 4], [25, 9], [25, 28], [7, 28]]), P.poly([[20, 4], [20, 9], [25, 9]]), P.line(11, 16, 21, 16), P.line(11, 21, 17, 21)],
    policy: [P.poly([[16, 3], [27, 8], [27, 18], [16, 29], [5, 18], [5, 8]]), P.line(11, 16, 15, 20), P.line(15, 20, 21, 12)],
    safety_boundary: [P.poly(ngon(16, 16, 11, 6)), P.line(16, 8, 16, 16), P.line(16, 19, 16, 20)],
    revocation: [P.poly([[7, 7], [25, 25]]), P.circle(16, 16, 9.5)],
  },

  // ---------------------------------------------------------------- states
  states: {
    dormant: [P.circle(16, 16, 7.5), P.circle(16, 16, 2.6)],
    active: [P.circle(16, 16, 7.5), P.circle(16, 16, 3), P.arc(16, 16, 11, 200, 320)],
    processing: [P.arc(16, 16, 10, 0, 260), P.circle(16, 16, 3)],
    success: [P.circle(16, 16, 10.5), P.poly([[10.5, 16], [14.5, 20], [22, 12]])],
    warning: [P.poly([[16, 4], [29, 27], [3, 27]]), P.line(16, 12, 16, 19), P.line(16, 22, 16, 23)],
    failure: [P.poly(ngon(16, 16, 11, 6)), P.line(11, 11, 21, 21), P.line(21, 11, 11, 21)],
    paused: [P.poly([[11, 6], [11, 26]]), P.poly([[21, 6], [21, 26]]), P.circle(16, 16, 11.5)],
    cancelled: [P.circle(16, 16, 10.5), P.line(10, 10, 22, 22)],
    offline: [P.circle(10, 16, 3), P.circle(22, 16, 3), P.line(13, 16, 19, 16)],
    synchronizing: [P.arc(16, 16, 9, 90, 340), P.poly([[20, 4], [24, 9], [17, 10]])],
  },

  // ------------------------------------------------------------ navigation
  navigation: {
    foundry: [P.poly([[6, 26], [6, 14], [16, 6], [26, 14], [26, 26]]), P.line(11, 26, 11, 19), P.line(21, 26, 21, 19), P.line(16, 6, 16, 14)],
    loom: [P.line(4, 10, 28, 22), P.line(4, 16, 28, 12), P.line(4, 22, 28, 18), P.circle(4, 16, 2), P.circle(28, 16, 2)],
    theatre: [P.poly([[7, 5], [27, 16], [7, 27]]), P.line(11, 16, 22, 16)],
    replay: [P.arc(16, 16, 10, 150, 30), P.poly([[9, 4], [8, 11], [15, 10]])],
    arena: [P.poly([[6, 24], [12, 12], [16, 18], [20, 8], [26, 24]])],
    guard: [P.poly([[16, 4], [26, 9], [26, 17], [16, 28], [6, 17], [6, 9]]), P.line(16, 12, 16, 20)],
    library: [P.poly([[6, 6], [13, 6], [13, 26], [6, 26]]), P.poly([[13, 6], [20, 6], [20, 26], [13, 26]]), P.poly([[20, 6], [26, 9], [26, 23], [20, 26]])],
    settings: [P.circle(16, 16, 4.5), P.arc(16, 16, 10.5, 0, 360), ...ngon(16, 16, 10.5, 8, 22.5).map((a, i, arr) => P.line(a[0], a[1], arr[(i + 1) % arr.length][0], arr[(i + 1) % arr.length][1]))],
  },
};

const BRAND = {
  /** Four interlocking filaments forming the WEFT emblem. */
  emblem: [
    P.path([[8, 6], [16, 16], [24, 6], [16, 26], [8, 16], [24, 16]]),
    P.circle(16, 16, 2.4),
  ],
  monogram: [P.path([[7, 5], [16, 16], [25, 5], [16, 27]]), P.circle(16, 16, 2.2)],
};

/** Strip any script elements, event handlers, or hrefs from glyph markup.
 * Authored primitives never emit these; this keeps generated SVG inert
 * even if a future primitive passes raw markup through. */
function sanitizeGlyphMarkup(markup) {
  return markup
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/\shref="[^"]*"/gi, '')
    .replace(/\shref='[^']*'/gi, '');
}

function svg(body) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" width="32" height="32" fill="none"`,
    `     stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">`,
    ...body.map((b) => `  ${sanitizeGlyphMarkup(b)}`),
    `</svg>`,
    '',
  ].join('\n');
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const manifest = { viewBox: VIEWBOX, strokeWidth: STROKE, families: {}, brand: {} };

  for (const [family, entries] of Object.entries(glyphs)) {
    const dir = join(OUT, family);
    await mkdir(dir, { recursive: true });
    for (const [name, body] of Object.entries(entries)) {
      await writeFile(join(dir, `${name}.svg`), svg(body), 'utf8');
    }
    manifest.families[family] = Object.keys(entries);
  }

  const brandDir = join(OUT, 'brand');
  await mkdir(brandDir, { recursive: true });
  for (const [name, body] of Object.entries(BRAND)) {
    await writeFile(join(brandDir, `${name}.svg`), svg(body), 'utf8');
  }
  manifest.brand = Object.keys(BRAND);

  await writeFile(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const total = Object.values(manifest.families).reduce((n, list) => n + list.length, 0);
  console.log(`WEFT glyphs: ${total} glyphs across ${Object.keys(manifest.families).length} families + ${manifest.brand.length} brand marks.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
