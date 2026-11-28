'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import type { EvaluationComparison } from '@/lib/api/domain';

/**
 * Case × candidate matrix. Each cell states pass/fail with a glyph + text.
 * Selecting a cell feeds the evidence inspector.
 */
export function ScoreMatrix({
  comparison,
  selected,
  onSelect,
}: {
  comparison: EvaluationComparison;
  selected: { caseId: string; label: string } | undefined;
  onSelect: (selection: { caseId: string; label: string }) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border" data-testid="score-matrix">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-surface-raised">
            <th scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">
              Case
            </th>
            {comparison.candidates.map((candidate) => (
              <th key={candidate.label} scope="col" className="px-3 py-2 type-micro-label uppercase text-text-secondary">
                {candidate.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparison.cases.map((kase) => (
            <tr key={kase.caseId} className="border-b border-border/60 last:border-b-0">
              <td className="px-3 py-2.5 type-body-small text-text-primary">{kase.caseName}</td>
              {comparison.candidates.map((candidate) => {
                const result = kase.byCandidate[candidate.label];
                if (!result) {
                  return (
                    <td key={candidate.label} className="px-3 py-2.5 type-body-small text-text-tertiary">
                      —
                    </td>
                  );
                }
                const isSelected =
                  selected?.caseId === kase.caseId && selected?.label === candidate.label;
                return (
                  <td key={candidate.label} className="px-3 py-1.5">
                    <button
                      onClick={() => onSelect({ caseId: kase.caseId, label: candidate.label })}
                      aria-pressed={isSelected}
                      className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 type-body-small transition-colors dur-micro ease-standard ${
                        isSelected ? 'border-accent bg-accent/10' : 'border-border hover:border-border-strong'
                      }`}
                    >
                      <Glyph
                        name={result.passed ? 'states/success' : 'states/failure'}
                        size={13}
                        className={result.passed ? 'text-success' : 'text-critical'}
                      />
                      <span className={result.passed ? 'text-success' : 'text-critical'}>
                        {result.passed ? 'pass' : 'fail'}
                      </span>
                      <span className="ml-auto font-mono text-text-tertiary">
                        {(result.score * 100).toFixed(0)}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
