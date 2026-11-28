import { copyFileSync } from 'node:fs';

copyFileSync(new URL('../src/tokens.json', import.meta.url), new URL('../dist/tokens.json', import.meta.url));
