import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';
import { themeBootstrapScript } from '@/lib/theme';
import { DEFAULT_THEME, themes } from '@weft/design-tokens';

export const metadata: Metadata = {
  title: {
    default: 'WEFT Studio',
    template: '%s — WEFT Studio',
  },
  description:
    'WEFT Studio — the web console for the spatial operating system for human-governed AI teams.',
};

export const viewport: Viewport = {
  // Default theme background, sourced from the canonical token file.
  themeColor: themes[DEFAULT_THEME].background,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap"
        />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
