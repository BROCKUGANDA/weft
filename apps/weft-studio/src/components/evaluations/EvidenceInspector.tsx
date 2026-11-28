'use client';

import { Glyph } from '@/components/glyph/Glyph';
import type { EvaluationComparison } from '@/lib/api/domain';

/** Evidence and failure reasons behind one selected case/candidate cell. */
export function EvidenceInspector({
  comparison,
  selected,
}: {
  comparison: EvaluationComparison;
  selected: { caseId: string; label: string } | undefined;
}) {
  const kase = comparison.cases.find((c) => c.caseId === selected?.caseId);
  const result = selected ? kase?.byCandidate[selected.label] : undefined;

  if (!selected || !kase || !result) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="flex items-center gap-2 type-body-small text-text-tertiary">
          <Glyph name="agents/verification" size={13} />
          Select a cell in the score matrix to inspect its evidence.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-4" data-testid="evidence-inspector">
      <div className="mb-2 flex items-center gap-2">
        <Glyph name={result.passed ? 'states/success' : 'states/failure'} size={15} className={result.passed ? 'text-success' : 'text-critical'} />
        <h3 className="type-heading-3 text-text-primary">{kase.caseName}</h3>
        <span className="ml-auto type-caption uppercase text-text-tertiary">{selected.label}</span>
      </div>
      {result.failureReason && (
        <p className="mb-2 type-body-small text-critical" role="alert">
          Failure: {result.failureReason}
        </p>
      )}
      <p className="mb-1.5 type-micro-label uppercase text-text-tertiary">Evidence</p>
      {result.evidence.length === 0 ? (
        <p className="type-body-small text-text-tertiary">No evidence recorded for this verdict.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {result.evidence.map((item, index) => (
            <li key={index} className="flex items-start gap-2 rounded-md border border-border bg-surface-raised px-3 py-2">
              <Glyph name="agents/knowledge" size={12} className="mt-0.5 shrink-0 text-accent" />
              <span className="font-mono type-diagnostic text-text-primary">{item}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-3 grid grid-cols-3 gap-3">
        <div>
          <dt className="type-micro-label uppercase text-text-tertiary">Latency</dt>
          <dd className="font-mono type-diagnostic text-text-primary">{result.latencyMs} ms</dd>
        </div>
        <div>
          <dt className="type-micro-label uppercase text-text-tertiary">Cost</dt>
          <dd className="font-mono type-diagnostic text-text-primary">${result.costUsd.toFixed(3)}</dd>
        </div>
        <div>
          <dt className="type-micro-label uppercase text-text-tertiary">Score</dt>
          <dd className="font-mono type-diagnostic text-text-primary">{(result.score * 100).toFixed(0)}%</dd>
        </div>
      </dl>
    </div>
  );
}
