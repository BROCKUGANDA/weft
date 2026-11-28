import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

/** Without globals, Testing Library does not auto-register cleanup. */
afterEach(() => cleanup());
