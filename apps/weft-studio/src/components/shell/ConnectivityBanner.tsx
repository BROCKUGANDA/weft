'use client';

import { useSyncExternalStore } from 'react';
import { Glyph } from '../glyph/Glyph';
import { connectivityStore, DEMO_MODE } from '@/lib/connectivity';
import { DEMO_MODE_LABEL } from '@/demo/label';
import { useQueryClient } from '@tanstack/react-query';
import { Badge } from '../ui/Badge';

/**
 * Connectivity truth-teller: reflects the data layer's observed state. Never
 * claims connectivity the requests did not demonstrate.
 */
export function ConnectivityBanner() {
  const store = useSyncExternalStore(
    connectivityStore.subscribe,
    connectivityStore.get,
    connectivityStore.get,
  );
  const queryClient = useQueryClient();

  if (store.state === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 type-caption uppercase text-text-tertiary">
        <Glyph name="states/synchronizing" size={12} />
        API connected
      </span>
    );
  }

  if (store.state === 'fixture') {
    return (
      <Badge tone="warning" glyph="states/warning">
        {DEMO_MODE_LABEL}
      </Badge>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1">
      <Glyph name="states/offline" size={13} className="text-warning" />
      <span className="type-caption uppercase text-warning">Backend unavailable</span>
      <button
        onClick={() => queryClient.invalidateQueries()}
        className="type-caption uppercase text-text-secondary underline underline-offset-2 hover:text-text-primary"
      >
        retry
      </button>
    </div>
  );
}

export function DemoModeNote() {
  if (!DEMO_MODE) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-warning/40 bg-warning/10 px-2 py-0.5 type-caption uppercase text-warning">
      <Glyph name="states/warning" size={12} />
      {DEMO_MODE_LABEL} mode
    </span>
  );
}
