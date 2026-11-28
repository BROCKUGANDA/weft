'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { Payload } from '@/lib/api/domain';

/** Shows a redacted payload body; the redaction flag is always visible. */
export function PayloadInspector({ payload }: { payload: Payload | undefined }) {
  if (!payload) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="flex items-center gap-2 type-body-small text-text-tertiary">
          <Glyph name="governance/lock" size={13} />
          No payload loaded.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-surface p-4" data-testid="payload-inspector">
      <div className="mb-2 flex items-center gap-2">
        <Glyph name="governance/lock" size={14} className="text-accent" />
        <h3 className="type-heading-3 text-text-primary">Payload</h3>
        <span
          className={`rounded-pill border px-2 py-0.5 type-caption uppercase ${
            payload.redacted
              ? 'border-success/40 bg-success/10 text-success'
              : 'border-warning/40 bg-warning/10 text-warning'
          }`}
        >
          {payload.redacted ? 'redacted by store' : 'unredacted'}
        </span>
        <span className="ml-auto font-mono type-diagnostic text-text-tertiary">{payload.contentType}</span>
      </div>
      <pre className="max-h-56 overflow-auto rounded-md bg-surface-raised p-3 font-mono type-diagnostic text-text-primary">
        {JSON.stringify(payload.content, null, 2)}
      </pre>
    </div>
  );
}
