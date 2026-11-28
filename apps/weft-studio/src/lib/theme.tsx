'use client';

/**
 * Theme provider for the three WEFT themes (Obsidian Loom, Porcelain Studio,
 * Nocturne Contrast). Switching sets `data-theme` on <html>, persists to
 * localStorage and animates only via token durations. Theme names come from the
 * generated module (single source: packages/design-tokens/src/tokens.json).
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_THEME, THEME_LABELS, THEME_NAMES, type ThemeName } from './theme-names.generated';

const STORAGE_KEY = 'weft.studio.theme';

interface ThemeContextValue {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => void;
  themes: ReadonlyArray<{ name: ThemeName; label: string }>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Inline script for <head> to apply the stored theme before first paint. */
export const themeBootstrapScript = `(function(){try{var t=localStorage.getItem('${STORAGE_KEY}');if(t&&${JSON.stringify(THEME_NAMES)}.indexOf(t)!==-1){document.documentElement.setAttribute('data-theme',t);}else{document.documentElement.setAttribute('data-theme','${DEFAULT_THEME}');}}catch(e){document.documentElement.setAttribute('data-theme','${DEFAULT_THEME}');}})();`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(DEFAULT_THEME);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && (THEME_NAMES as readonly string[]).includes(stored)) {
      setThemeState(stored as ThemeName);
      document.documentElement.setAttribute('data-theme', stored);
    }
  }, []);

  const setTheme = useCallback((next: ThemeName) => {
    setThemeState(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private-mode storage failures leave the theme session-scoped.
    }
  }, []);

  const themes = useMemo(
    () => THEME_NAMES.map((name) => ({ name, label: THEME_LABELS[name] })),
    [],
  );

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
