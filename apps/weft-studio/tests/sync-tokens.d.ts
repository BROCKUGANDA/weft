declare module '../../scripts/sync-tokens.mjs' {
  export function generateAll(): {
    tokensCss: string;
    stylesTokensCss: string;
    themeNames: string;
    glyphRegistry: string;
    glyphCount: number;
  };
}
