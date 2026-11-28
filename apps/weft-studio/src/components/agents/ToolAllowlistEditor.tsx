'use client';

import { useMemo, useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Checkbox } from '@/components/ui/Field';

/**
 * Tool allow-list editor. Entries can be typed ids (tool.*) or picked from the
 * organization's connector capabilities. Unlisted tools stay forbidden unless
 * toolPolicy.allowUnlistedTools is flipped — which this editor surfaces as a
 * governance warning.
 */
export function ToolAllowlistEditor({
  allowedToolIds,
  onChange,
  suggestedTools = [],
  allowUnlistedTools,
  onPatchPolicy,
  errors,
}: {
  allowedToolIds: string[];
  onChange: (ids: string[]) => void;
  suggestedTools?: Array<{ toolId: string; description: string }>;
  allowUnlistedTools: boolean;
  onPatchPolicy: (patch: { allowUnlistedTools?: boolean; requireExplicitToolApproval?: boolean; maxCallsPerRun?: number }) => void;
  errors: Record<string, string>;
}) {
  const [draft, setDraft] = useState('');

  const filteredSuggestions = useMemo(
    () =>
      suggestedTools.filter(
        (tool) => !allowedToolIds.includes(tool.toolId) && tool.toolId.includes(draft.toLowerCase()),
      ),
    [suggestedTools, allowedToolIds, draft],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="tool-draft" className="type-caption uppercase text-text-secondary">
          Allowed tools
        </label>
        {allowedToolIds.length === 0 ? (
          <p className="type-body-small text-text-tertiary">
            No tools allowed yet — this agent can only reason over context.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {allowedToolIds.map((toolId) => (
              <li key={toolId}>
                <button
                  type="button"
                  onClick={() => onChange(allowedToolIds.filter((t) => t !== toolId))}
                  aria-label={`Remove ${toolId} from the allow-list`}
                  className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface-raised px-2.5 py-1 font-mono type-diagnostic text-text-primary hover:border-critical hover:text-critical"
                >
                  {toolId}
                  <Glyph name="states/cancelled" size={10} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <input
            id="tool-draft"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="tool.example_search"
            className="h-9 flex-1 rounded-md border border-border bg-surface-raised px-3 font-mono type-diagnostic text-text-primary placeholder:text-text-tertiary focus:border-accent"
          />
          <Button
            size="sm"
            variant="secondary"
            glyph="systems/tool"
            onClick={() => {
              const value = draft.trim();
              if (value && !allowedToolIds.includes(value)) onChange([...allowedToolIds, value]);
              setDraft('');
            }}
          >
            Allow
          </Button>
        </div>
        {errors.allowedToolIds && <p className="type-body-small text-critical">{errors.allowedToolIds}</p>}
      </div>

      {filteredSuggestions.length > 0 && (
        <div>
          <p className="mb-1.5 type-micro-label uppercase text-text-tertiary">From your connectors</p>
          <ul className="flex flex-col gap-1.5">
            {filteredSuggestions.slice(0, 6).map((tool) => (
              <li key={tool.toolId} className="flex items-center gap-2.5 rounded-md border border-border bg-surface-raised px-3 py-2">
                <Glyph name="systems/connector" size={14} className="text-accent" />
                <span className="font-mono type-diagnostic text-text-primary">{tool.toolId}</span>
                <span className="min-w-0 flex-1 truncate type-body-small text-text-secondary">{tool.description}</span>
                <Button size="sm" variant="ghost" onClick={() => onChange([...allowedToolIds, tool.toolId])}>
                  Allow
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="rounded-lg border border-border bg-surface p-4">
        <legend className="flex items-center gap-1.5 px-1 type-caption uppercase text-text-secondary">
          <Glyph name="governance/policy" size={13} />
          Tool policy
        </legend>
        <div className="flex flex-col gap-2.5">
          <Checkbox
            label="Allow tools that are not on the allow-list"
            checked={allowUnlistedTools}
            onChange={(e) => onPatchPolicy({ allowUnlistedTools: e.target.checked })}
          />
          {allowUnlistedTools && (
            <Badge tone="warning" glyph="governance/safety_boundary">
              Unlisted tools raise the governance surface — the policy engine still applies.
            </Badge>
          )}
          <Checkbox
            label="Require explicit approval per tool call"
            checked={allowUnlistedTools ? false : true}
            onChange={(e) => onPatchPolicy({ requireExplicitToolApproval: e.target.checked })}
          />
          <p className="type-body-small text-text-tertiary">
            Tool calls beyond maxCallsPerRun stop the run with a policy event.
          </p>
        </div>
      </fieldset>
    </div>
  );
}
