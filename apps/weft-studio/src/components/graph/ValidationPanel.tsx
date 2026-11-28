'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import type { GraphIssue } from './ConnectionValidator';

export interface RejectionRecord {
  reason: string;
  code: string;
  at: number;
}

/**
 * Lists structural issues and the most recent refused connection with its
 * reason. Refusals are never silent — they land here AND raise a toast.
 */
export function ValidationPanel({
  issues,
  lastRejection,
  onFocusNode,
}: {
  issues: GraphIssue[];
  lastRejection: RejectionRecord | null;
  onFocusNode?: (nodeId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {lastRejection && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-critical/50 bg-critical/10 px-3 py-2.5"
          data-testid="connection-rejection"
        >
          <Glyph name="states/failure" size={15} className="mt-0.5 shrink-0 text-critical" />
          <div>
            <p className="type-body-small font-medium text-critical">Connection refused</p>
            <p className="type-body-small text-text-primary">{lastRejection.reason}</p>
            <p className="type-diagnostic font-mono text-text-tertiary">code: {lastRejection.code}</p>
          </div>
        </div>
      )}

      {issues.length === 0 ? (
        <p className="flex items-center gap-2 type-body-small text-success">
          <Glyph name="states/success" size={14} />
          No structural issues found in this graph.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {issues.map((issue, index) => (
            <li
              key={`${issue.code}-${index}`}
              className={`flex items-start gap-2 rounded-md border px-2.5 py-2 ${
                issue.severity === 'error'
                  ? 'border-critical/40 text-text-primary'
                  : 'border-warning/40 text-text-primary'
              }`}
            >
              <Glyph
                name={issue.severity === 'error' ? 'states/failure' : 'states/warning'}
                size={13}
                className={`mt-0.5 shrink-0 ${issue.severity === 'error' ? 'text-critical' : 'text-warning'}`}
              />
              <span className="type-body-small">{issue.message}</span>
              {issue.nodeId && onFocusNode && (
                <Button size="sm" variant="ghost" onClick={() => onFocusNode(issue.nodeId!)}>
                  Focus
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
