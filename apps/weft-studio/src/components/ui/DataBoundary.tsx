'use client';

import type { ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';
import { EmptyState } from './EmptyState';
import { Button } from './Button';
import { SkeletonRows } from './Skeleton';
import { useQueryClient } from '@tanstack/react-query';
import { BackendUnavailableError, isBackendUnavailable } from '@/lib/api/client';
import { connectivityStore, DEMO_MODE } from '@/lib/connectivity';
import { useSyncExternalStore } from 'react';
import { DEMO_MODE_LABEL } from '@/demo/label';

type QueryState =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'empty' }
  | { kind: 'data' };

/**
 * The data boundary every page renders through: loading -> skeleton, backend
 * unavailable -> honest offline panel (no fake rows), other errors -> error
 * panel with the correlation id, empty -> per-context EmptyState, data ->
 * children. The data layer never crashes the shell.
 */
export function DataBoundary({
  state,
  empty,
  children,
  sectionName,
}: {
  state: QueryState;
  /** Context-specific empty state element (required so empties are never generic). */
  empty: ReactNode;
  children: ReactNode;
  sectionName: string;
}) {
  const queryClient = useQueryClient();
  const store = useSyncExternalStore(connectivityStore.subscribe, connectivityStore.get, connectivityStore.get);

  if (state.kind === 'loading') {
    return (
      <div aria-busy="true">
        <SkeletonRows />
      </div>
    );
  }

  if (state.kind === 'error') {
    const offline = isBackendUnavailable(state.error);
    const correlationId =
      state.error instanceof BackendUnavailableError
        ? state.error.correlationId
        : (state.error as { correlationId?: string } | null)?.correlationId;
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-warning/40 bg-warning/5 px-5 py-6">
        <span className="inline-flex items-center gap-2 type-heading-3 text-warning">
          <Glyph name={offline ? 'states/offline' : 'states/failure'} size={18} />
          {offline ? 'Backend unavailable' : `Could not load ${sectionName.toLowerCase()}`}
        </span>
        <p className="type-body-small text-text-secondary">
          {offline
            ? 'The WEFT API is unreachable. Nothing is shown because nothing was received — no placeholder rows are rendered.'
            : 'The request failed. Details below; retry when ready.'}
        </p>
        <p className="type-diagnostic font-mono text-text-tertiary">
          {state.error instanceof Error ? state.error.message : String(state.error)}
        </p>
        {correlationId && (
          <p className="type-diagnostic font-mono text-text-tertiary">correlation: {correlationId}</p>
        )}
        <Button variant="secondary" glyph="workflow/retry" onClick={() => queryClient.invalidateQueries()}>
          Retry
        </Button>
      </div>
    );
  }

  if (state.kind === 'empty') return <>{empty}</>;

  return (
    <>
      {(DEMO_MODE || store.fixtureMode) && (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-pill border border-warning/40 bg-warning/10 px-2.5 py-1 type-caption uppercase text-warning">
          <Glyph name="states/warning" size={12} />
          {DEMO_MODE_LABEL} — data is bundled sample data, not live
        </p>
      )}
      {children}
    </>
  );
}

/** Derives a DataBoundary state from a TanStack Query result. */
export function queryState<T>(
  result: { isPending: boolean; isError: boolean; error: unknown; data: T | undefined },
  isEmpty?: (data: T) => boolean,
): QueryState {
  if (result.isPending) return { kind: 'loading' };
  if (result.isError) return { kind: 'error', error: result.error };
  if (result.data === undefined) return { kind: 'loading' };
  if (isEmpty?.(result.data)) return { kind: 'empty' };
  return { kind: 'data' };
}

/** Standard wrapper for the per-context empty states used across list pages. */
export function ContextEmpty(props: Parameters<typeof EmptyState>[0]) {
  return <EmptyState {...props} />;
}
