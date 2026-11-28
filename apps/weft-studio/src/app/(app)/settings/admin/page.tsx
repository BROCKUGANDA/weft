'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { usePolicies, useActivatePolicy, useAudit } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatDateTime } from '@/lib/format';

export default function AdminSettingsPage() {
  const policies = usePolicies();
  const audit = useAudit();
  const { can, role } = useSession();
  const { showToast } = useToast();
  const activate = useActivatePolicy();

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Admin</h1>
        <p className="type-body text-text-secondary">
          Policy versions and the audit trail. Activation requires owner and is itself audited.
        </p>
      </header>

      <section aria-label="Policy versions">
        <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
          <Glyph name="governance/policy" size={17} />
          Policy versions
        </h2>
        <DataBoundary
          sectionName="Policies"
          state={queryState(policies, (page) => page.data.length === 0)}
          empty={
            <EmptyState
              glyph="governance/policy"
              title="No policy versions"
              explanation="Create the first policy version to authorize any execution."
            />
          }
        >
          <ul className="flex flex-col gap-2.5">
            {(policies.data?.data ?? []).map((policy) => (
              <li key={policy.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                <Badge tone={policy.status === 'active' ? 'success' : 'neutral'} glyph="governance/policy">
                  v{policy.version} · {policy.status}
                </Badge>
                <span className="font-mono type-diagnostic text-text-tertiary">{policy.contentHash.slice(0, 12)}…</span>
                <span className="type-caption text-text-tertiary">
                  default level {policy.defaultExecutionLevel} · updated {formatDateTime(policy.updatedAt)}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  className="ml-auto"
                  glyph="governance/approval"
                  disabled={policy.status === 'active' || !can('owner')}
                  title={can('owner') ? undefined : `Activation requires owner (you are ${role ?? 'signed out'})`}
                  loading={activate.isPending}
                  onClick={async () => {
                    try {
                      await activate.mutateAsync(policy.id);
                      showToast({ title: `Policy v${policy.version} activated`, tone: 'success' });
                    } catch (error) {
                      showToast({ title: 'Activation failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                    }
                  }}
                >
                  Activate
                </Button>
              </li>
            ))}
          </ul>
        </DataBoundary>
      </section>

      <section aria-label="Audit trail export">
        <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
          <Glyph name="governance/audit" size={17} />
          Audit trail
        </h2>
        <Card>
          <CardHeader
            title="Governance events"
            glyph="governance/audit"
            subtitle="Admin-only view; exports via the contract's audit export endpoint"
            actions={
              <Button
                size="sm"
                variant="secondary"
                glyph="systems/file"
                disabled={!can('admin') || !audit.data}
                onClick={() => {
                  if (!audit.data) return;
                  const blob = new Blob([JSON.stringify(audit.data.data, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const anchor = document.createElement('a');
                  anchor.href = url;
                  anchor.download = 'weft-audit-export.json';
                  anchor.click();
                  URL.revokeObjectURL(url);
                  showToast({ title: 'Audit export downloaded', tone: 'success' });
                }}
              >
                Export JSON
              </Button>
            }
          />
          <CardBody>
            <DataBoundary
              sectionName="Audit trail"
              state={queryState(audit, (page) => page.data.length === 0)}
              empty={<EmptyState glyph="governance/audit" title="No audit events" explanation="Events appear as governance actions happen." />}
            >
              {audit.data ? (
                <ul className="flex flex-col gap-1.5">
                  {audit.data.data.slice(0, 10).map((event) => (
                    <li key={event.id} className="flex flex-wrap items-center gap-2.5 rounded-md border border-border bg-surface-raised px-3 py-2">
                      <StatusPill kind="generic" state={event.outcome} />
                      <span className="font-mono type-diagnostic text-text-primary">{event.action}</span>
                      <span className="type-caption text-text-tertiary">
                        {event.actorType} {event.actorId} → {event.targetType} {event.targetId.slice(-6)}
                      </span>
                      <span className="ml-auto type-caption text-text-tertiary">{formatDateTime(event.occurredAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <SkeletonRows rows={4} />
              )}
            </DataBoundary>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
