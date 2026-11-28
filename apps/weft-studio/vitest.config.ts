import { defineConfig } from 'vitest/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./tests/setup.ts'],
  },
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': resolve(here, 'src'),
      '@weft/shared-types': resolve(here, '../../packages/shared-types/src/index.ts'),
      '@weft/validation-schemas': resolve(here, '../../packages/validation-schemas/src/index.ts'),
      '@weft/api-contracts': resolve(here, '../../packages/api-contracts/src/index.ts'),
      '@weft/design-tokens': resolve(here, '../../packages/design-tokens/src/index.ts'),
    },
  },
});
