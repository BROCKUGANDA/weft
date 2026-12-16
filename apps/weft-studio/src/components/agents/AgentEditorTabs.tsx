'use client';

import { useMemo, useState } from 'react';
import { agentConfigSchema } from '@weft/validation-schemas';
import type { Agent, AgentConfig, AgentVersion } from '@weft/shared-types';
import { Button } from '../ui/Button';
import { Tabs, TabPanel, type TabItem } from '../ui/Tabs';
import { Input, Textarea } from '../ui/Field';
import { Select } from '../ui/Select';
import { Badge } from '../ui/Badge';
import { ModelSettingsForm } from './ModelSettingsForm';
import { ToolAllowlistEditor } from './ToolAllowlistEditor';
import { PermissionMatrix } from './PermissionMatrix';
import { ContextPolicyEditor } from './ContextPolicyEditor';
import { MemoryPolicyEditor } from './MemoryPolicyEditor';
import { LimitsForm } from './LimitsForm';
import { EvaluationTab } from './EvaluationTab';
import { StatusPill } from '../ui/StatusPill';
import { issuesByPath } from '@/lib/sync/revision';
import { useUnsavedGuard } from '@/lib/sync/unsaved-changes';
import { useSaveAgentDraft, useValidateAgent, usePublishAgent, useAgentVersions } from '@/lib/api/queries';
import { useToast } from '../ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatRelativeTime, formatId } from '@/lib/format';
import type { z } from 'zod';

/** The editor works on a complete config; defaults are filled before editing. */
type AgentDraft = AgentConfig;

const TABS: TabItem[] = [
  { id: 'identity', label: 'Identity', glyph: 'agents/research' },
  { id: 'model', label: 'Model', glyph: 'systems/model' },
  { id: 'tools', label: 'Tools', glyph: 'systems/tool' },
  { id: 'permissions', label: 'Permissions', glyph: 'governance/permission' },
  { id: 'context', label: 'Context', glyph: 'systems/context' },
  { id: 'memory', label: 'Memory', glyph: 'systems/memory' },
  { id: 'limits', label: 'Limits', glyph: 'workflow/delay' },
  { id: 'evaluation', label: 'Evaluation', glyph: 'navigation/arena' },
  { id: 'versions', label: 'Version history', glyph: 'governance/audit' },
];

/**
 * The agent editor: tabbed configuration over a draft AgentConfig, validated
 * by the platform zod schema, saved as a NEW DRAFT VERSION (never overwriting
 * published history), publishable by admins.
 */
export function AgentEditorTabs({ agent, versions }: { agent: Agent; versions?: AgentVersion[] }) {
  const { showToast } = useToast();
  const { setDirty, dirty } = useUnsavedGuard();
  const { can, role } = useSession_role();

  const latest = versions?.[0];
  const [tab, setTab] = useState('identity');
  // Seed from the latest stored config when it validates; otherwise seed the
  // raw stored/default shape so the form renders and per-field validation
  // (on Validate/Save) reports what is missing — never crash to the boundary.
  const [draft, setDraft] = useState<AgentDraft>(() => {
    const candidate = latest?.config ?? defaultConfig(agent);
    const parsed = agentConfigSchema.safeParse(candidate);
    return (parsed.success ? parsed.data : candidate) as unknown as AgentConfig;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const saveDraft = useSaveAgentDraft(agent.id);
  const validateAgent = useValidateAgent(agent.id);
  const publish = usePublishAgent(agent.id);
  const versionsQuery = useAgentVersions(agent.id);
  const versionList = versionsQuery.data?.data ?? versions ?? [];

  const patch = (update: Partial<AgentDraft>) => {
    setDraft((prev) => ({ ...prev, ...update }));
    setDirty('dirty');
  };

  const suggestedTools = useMemo(
    () => [
      { toolId: 'tool.file_search', description: 'Search uploaded and indexed documents' },
      { toolId: 'tool.github_search', description: 'Search repositories, issues, PRs' },
      { toolId: 'tool.postgres_query', description: 'Read-only SQL against configured databases' },
    ],
    [],
  );

  const runValidate = async () => {
    const parsed = agentConfigSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(issuesByPath(parsed.error.issues));
      showToast({ title: 'Config has validation errors', tone: 'warning' });
      return;
    }
    setErrors({});
    try {
      const report = await validateAgent.mutateAsync(parsed.data);
      showToast({
        title: report.valid ? 'Configuration is valid' : `Validation found ${report.errors} errors`,
        description: report.issues[0]?.message,
        tone: report.valid ? 'success' : 'warning',
      });
    } catch (error) {
      showToast({
        title: 'Validation request failed',
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  const save = async () => {
    const parsed = agentConfigSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(issuesByPath(parsed.error.issues));
      showToast({ title: 'Fix the highlighted fields first', tone: 'warning' });
      return;
    }
    setErrors({});
    try {
      await saveDraft.mutateAsync(parsed.data);
      setDirty('clean');
      showToast({ title: 'Draft version created', description: 'Publish when an admin approves it.', tone: 'success' });
    } catch (error) {
      showToast({
        title: 'Save failed',
        correlationId: isApiError(error) ? error.correlationId : undefined,
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill kind="lifecycle" state={agent.lifecycleState} />
        <Badge glyph="governance/audit">{formatId(agent.currentVersionId)}</Badge>
        {dirty === 'dirty' && <Badge tone="warning" glyph="states/warning">Unsaved changes</Badge>}
        <span className="ml-auto flex items-center gap-2">
          <Button variant="secondary" glyph="agents/verification" loading={validateAgent.isPending} onClick={() => void runValidate()}>
            Validate
          </Button>
          <Button variant="secondary" glyph="states/success" loading={saveDraft.isPending} onClick={() => void save()}>
            Save draft version
          </Button>
          <Button
            variant="primary"
            glyph="governance/approval"
            loading={publish.isPending}
            disabled={!can('admin')}
            title={can('admin') ? undefined : `Publishing requires admin (you are ${role ?? 'signed out'})`}
            onClick={async () => {
              try {
                await publish.mutateAsync();
                showToast({ title: 'Version published', tone: 'success' });
              } catch (error) {
                showToast({
                  title: 'Publish failed',
                  correlationId: isApiError(error) ? error.correlationId : undefined,
                  tone: 'error',
                });
              }
            }}
          >
            Publish
          </Button>
        </span>
      </div>

      <Tabs items={TABS} active={tab} onChange={setTab} ariaLabel="Agent editor sections" />

      <TabPanel id="identity" active={tab}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Name" required value={draft.name} onChange={(e) => patch({ name: e.target.value })} error={errors.name} />
          <Input label="Role title" required value={draft.roleTitle} onChange={(e) => patch({ roleTitle: e.target.value })} error={errors.roleTitle} />
          <Select
            label="Role template"
            required
            options={[
              'research', 'analysis', 'verification', 'extraction', 'planning', 'monitoring',
              'security_investigation', 'code_review', 'knowledge', 'reporting', 'routing', 'custom',
            ].map((r) => ({ value: r, label: r.replace(/_/g, ' ') }))}
            value={draft.role}
            onChange={(e) => patch({ role: e.target.value as AgentDraft['role'] })}
            error={errors.role}
          />
          <div className="sm:col-span-2">
            <Textarea
              label="Description"
              required
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
              error={errors.description}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="System instructions"
              required
              value={draft.systemInstructions}
              onChange={(e) => patch({ systemInstructions: e.target.value })}
              error={errors.systemInstructions}
              hint="At least 10 characters — this is the agent's charter."
              className="min-h-[140px]"
            />
          </div>
        </div>
      </TabPanel>

      <TabPanel id="model" active={tab}>
        <ModelSettingsForm model={draft.model} onPatch={(model) => patch({ model: { ...draft.model, ...model } })} errors={errors} />
      </TabPanel>

      <TabPanel id="tools" active={tab}>
        <ToolAllowlistEditor
          allowedToolIds={draft.allowedToolIds}
          onChange={(allowedToolIds) => patch({ allowedToolIds })}
          suggestedTools={suggestedTools}
          allowUnlistedTools={draft.toolPolicy.allowUnlistedTools}
          onPatchPolicy={(toolPolicyPatch) => patch({ toolPolicy: { ...draft.toolPolicy, ...toolPolicyPatch } })}
          errors={errors}
        />
      </TabPanel>

      <TabPanel id="permissions" active={tab}>
        <PermissionMatrix permissions={draft.dataPermissions} onChange={(dataPermissions) => patch({ dataPermissions })} />
      </TabPanel>

      <TabPanel id="context" active={tab}>
        <ContextPolicyEditor policy={draft.contextPolicy} onPatch={(contextPolicy) => patch({ contextPolicy: { ...draft.contextPolicy, ...contextPolicy } })} />
      </TabPanel>

      <TabPanel id="memory" active={tab}>
        <MemoryPolicyEditor policy={draft.memoryPolicy} onPatch={(memoryPolicy) => patch({ memoryPolicy: { ...draft.memoryPolicy, ...memoryPolicy } })} />
      </TabPanel>

      <TabPanel id="limits" active={tab}>
        <LimitsForm
          tokenLimits={draft.tokenLimits}
          timeouts={draft.timeouts}
          retryPolicy={draft.retryPolicy}
          costBudget={draft.costBudget}
          onPatch={({ tokenLimits, timeouts, retryPolicy, costBudget }) =>
            patch({
              tokenLimits: tokenLimits ? { ...draft.tokenLimits, ...tokenLimits } : undefined,
              timeouts: timeouts ? { ...draft.timeouts, ...timeouts } : undefined,
              retryPolicy: retryPolicy ? { ...draft.retryPolicy, ...retryPolicy } : undefined,
              costBudget: costBudget ? { ...draft.costBudget, ...costBudget } : undefined,
            } as Partial<AgentDraft>)
          }
        />
      </TabPanel>

      <TabPanel id="evaluation" active={tab}>
        <EvaluationTab agentId={agent.id} agentVersionId={agent.currentVersionId} />
      </TabPanel>

      <TabPanel id="versions" active={tab}>
        <ol className="flex flex-col gap-2">
          {versionList.map((version) => (
            <li key={version.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
              <Badge tone={version.status === 'published' ? 'success' : version.status === 'deprecated' ? 'offline' : 'accent'} glyph="governance/audit">
                v{version.version} · {version.status}
              </Badge>
              <span className="font-mono type-diagnostic text-text-tertiary">{version.configHash}</span>
              <span className="type-body-small text-text-secondary">{version.notes ?? 'No notes.'}</span>
              <span className="ml-auto type-caption text-text-tertiary">
                {version.createdBy} · {formatRelativeTime(version.createdAt)}
              </span>
            </li>
          ))}
          {versionList.length === 0 && (
            <p className="type-body-small text-text-tertiary">No versions recorded yet.</p>
          )}
        </ol>
      </TabPanel>
    </div>
  );
}

// Small indirection so the editor can show permission states without prop drilling.
import { useSession } from '@/lib/auth/session-context';
function useSession_role() {
  const { can, role } = useSession();
  return { can, role };
}

function defaultConfig(agent: Agent): AgentConfig {
  return {
    name: agent.name,
    description: '',
    role: agent.role,
    roleTitle: agent.name,
    systemInstructions: '',
    model: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
    allowedToolIds: [],
    toolPolicy: { allowUnlistedTools: false, requireExplicitToolApproval: true, maxCallsPerRun: 50 },
    dataPermissions: [],
    contextPolicy: {
      sources: [],
      maxChunksPerRetrieval: 12,
      maxContextTokens: 32000,
      enforceAccessScope: true,
      requireCitations: true,
    },
    memoryPolicy: {
      scopes: ['run'],
      writePolicy: 'on_success',
      maxRecords: 1000,
      requireValidationForPromotion: true,
    },
    tokenLimits: { contextTokens: 128000, maxOutputTokens: 8192 },
    timeouts: { requestTimeoutMs: 120000, totalRunTimeoutMs: 600000, cancellationGraceMs: 15000 },
    retryPolicy: {
      maxAttempts: 3,
      initialDelayMs: 1000,
      backoffFactor: 2,
      maxDelayMs: 60000,
      retryOn: ['provider_timeout', 'rate_limited', 'tool_unavailable'],
    },
    costBudget: { maxCostUsd: 2, currency: 'USD', warnAtPercent: 80 },
    outputSchema: { format: 'json', schema: { type: 'object', properties: {} }, requireSchemaValid: true },
  };
}
