'use client';

import { useEffect } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';

/**
 * Route error boundary for the console. Renders the canonical WEFT error
 * panel (never a raw stack) and offers a reset retry.
 */
export default function ConsoleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[weft-studio] route error', error.message);
  }, [error]);

  return (
    <div className="flex flex-col items-start gap-4 rounded-md border border-critical/40 bg-surface-raised p-6" role="alert">
      <span className="inline-flex items-center gap-2 type-caption uppercase text-critical">
        <Glyph name="states/failure" size={14} />
        WEFT-PLATFORM-001
      </span>
      <h1 className="font-display type-heading-2 text-text-primary">This view failed to load</h1>
      <p className="type-body text-text-secondary">
        The console hit an unexpected error rendering this section. Your saved work is unaffected —
        retry, or navigate elsewhere from the sidebar.
      </p>
      {error.digest && (
        <p className="font-mono type-diagnostic text-text-tertiary">Correlation: {error.digest}</p>
      )}
      <Button variant="primary" onClick={reset}>
        Retry
      </Button>
    </div>
  );
}
