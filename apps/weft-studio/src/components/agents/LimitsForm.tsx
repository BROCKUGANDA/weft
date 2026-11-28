'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { NumberField } from '@/components/ui/Field';
import type { TokenLimits, TimeoutPolicy, RetryPolicy } from '@weft/shared-types';

/** Token budgets, timeouts and retry behavior for one agent. */
export function LimitsForm({
  tokenLimits,
  timeouts,
  retryPolicy,
  costBudget,
  onPatch,
}: {
  tokenLimits: TokenLimits;
  timeouts: TimeoutPolicy;
  retryPolicy: RetryPolicy;
  costBudget: { maxCostUsd: number; currency: 'USD'; warnAtPercent: number };
  onPatch: (patch: {
    tokenLimits?: Partial<TokenLimits>;
    timeouts?: Partial<TimeoutPolicy>;
    retryPolicy?: Partial<RetryPolicy>;
    costBudget?: Partial<{ maxCostUsd: number; warnAtPercent: number }>;
  }) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="systems/model" size={13} />
          Token limits
        </legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField
            label="Context tokens"
            min={256}
            max={2000000}
            value={tokenLimits.contextTokens}
            onChange={(v) => onPatch({ tokenLimits: { contextTokens: v ?? tokenLimits.contextTokens } })}
          />
          <NumberField
            label="Max output tokens"
            min={64}
            max={200000}
            value={tokenLimits.maxOutputTokens}
            onChange={(v) => onPatch({ tokenLimits: { maxOutputTokens: v ?? tokenLimits.maxOutputTokens } })}
          />
          <NumberField
            label="Per-run token budget (optional)"
            min={100}
            value={tokenLimits.perRunTokenBudget}
            onChange={(v) => onPatch({ tokenLimits: { perRunTokenBudget: v ? Math.round(v) : undefined } })}
          />
        </div>
      </fieldset>

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="workflow/delay" size={13} />
          Timeouts (ms)
        </legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField
            label="Request timeout"
            min={1000}
            max={600000}
            value={timeouts.requestTimeoutMs}
            onChange={(v) => onPatch({ timeouts: { requestTimeoutMs: v ?? timeouts.requestTimeoutMs } })}
          />
          <NumberField
            label="Total run timeout"
            min={1000}
            max={3600000}
            value={timeouts.totalRunTimeoutMs}
            onChange={(v) => onPatch({ timeouts: { totalRunTimeoutMs: v ?? timeouts.totalRunTimeoutMs } })}
          />
          <NumberField
            label="Cancellation grace"
            min={0}
            max={120000}
            value={timeouts.cancellationGraceMs}
            onChange={(v) => onPatch({ timeouts: { cancellationGraceMs: v ?? timeouts.cancellationGraceMs } })}
          />
        </div>
      </fieldset>

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="workflow/retry" size={13} />
          Retry policy
        </legend>
        <div className="grid gap-3 sm:grid-cols-4">
          <NumberField
            label="Max attempts (1–10)"
            min={1}
            max={10}
            value={retryPolicy.maxAttempts}
            onChange={(v) => onPatch({ retryPolicy: { maxAttempts: v ?? retryPolicy.maxAttempts } })}
          />
          <NumberField
            label="Initial delay (ms)"
            min={0}
            max={60000}
            value={retryPolicy.initialDelayMs}
            onChange={(v) => onPatch({ retryPolicy: { initialDelayMs: v ?? retryPolicy.initialDelayMs } })}
          />
          <NumberField
            label="Backoff factor (1–10)"
            min={1}
            max={10}
            step={0.5}
            value={retryPolicy.backoffFactor}
            onChange={(v) => onPatch({ retryPolicy: { backoffFactor: v ?? retryPolicy.backoffFactor } })}
          />
          <NumberField
            label="Max delay (ms)"
            min={0}
            max={600000}
            value={retryPolicy.maxDelayMs}
            onChange={(v) => onPatch({ retryPolicy: { maxDelayMs: v ?? retryPolicy.maxDelayMs } })}
          />
        </div>
        <p className="mt-2 font-mono type-diagnostic text-text-tertiary">
          retry on: {retryPolicy.retryOn.join(', ')}
        </p>
      </fieldset>

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="systems/database" size={13} />
          Cost budget
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            label="Max cost per run (USD)"
            min={0.01}
            max={1000}
            step={0.5}
            value={costBudget.maxCostUsd}
            onChange={(v) => onPatch({ costBudget: { maxCostUsd: v ?? costBudget.maxCostUsd } })}
          />
          <NumberField
            label="Warn at (% of budget)"
            min={1}
            max={100}
            value={costBudget.warnAtPercent}
            onChange={(v) => onPatch({ costBudget: { warnAtPercent: v ?? costBudget.warnAtPercent } })}
          />
        </div>
      </fieldset>
    </div>
  );
}
