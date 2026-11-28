/** Ambient declaration for the token-sync build script imported by unit tests. */
declare module '*/sync-tokens.mjs' {
  export function generateTokenCss(): string;
  export function generateGlyphRegistry(): string;
  export function generateAll(): { glyphCount: number };
  export function main(): void;
}
