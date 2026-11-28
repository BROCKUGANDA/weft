'use client';

import { Glyph } from '@/components/glyph/Glyph';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { PermissionMatrixTable } from '@/components/guard/PermissionMatrixTable';
import { ExecutionLevelSelector } from '@/components/guard/ExecutionLevelSelector';
import { ApprovalConfigForm } from '@/components/guard/ApprovalConfigForm';
import { AuditTimeline } from '@/components/guard/AuditTimeline';
import { EmergencyStopButton } from '@/components/guard/EmergencyStopButton';
import { useCurrentPolicy, useAudit } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useToast } from '@/components/ui/Toast';
import { formatUsd } from '@/lib/format';

export default function GuardPage() {
  const policy = useCurrentPolicy();
  const audit = useAudit();
  const { can, role } = useSession();
  const { showToast } = useToast();

  return (
    <div className="flex flex-col gap-5">
      <header>
        <div className="flex items-center gap-3">
          <Glyph name="navigation/guard" size={24} className="text-accent" />
          <h1 className="font-display type-heading-1 text-text-primary">WEFT Guard</h1>
          {policy.data?.emergencyStop.active && (
            <Badge tone="critical" glyph="governance/restricted">
              Stop engaged
            </Badge>
          )}
        </div>
        <p className="type-body text-text-secondary">
          The policy engine is the only path to consequential operations. This page shows the active
          policy — it does not bypass it.
        </p>
      </header>

      <DataBoundary
        sectionName="Active policy"
        state={queryState(policy)}
        empty={
          <EmptyState
            glyph="governance/policy"
            title="No active policy"
            explanation="The organization has no active policy version, so no execution is authorized. An owner must create and activate one."
          />
        }
      >
        {policy.data ? (
          <div className="flex flex-col gap-5">
            <EmergencyStopButton policy={policy.data} />

            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="governance/safety_boundary" size={12} />
                    Default execution level
                  </p>
                  <p className="type-heading-3 text-text-primary">{policy.data.defaultExecutionLevel}</p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="systems/database" size={12} />
                    Budget ceilings
                  </p>
                  <p className="font-mono type-body-small text-text-primary">
                    {formatUsd(policy.data.budget.dailyUsd)}/day · {formatUsd(policy.data.budget.monthlyUsd)}/mo ·{' '}
                    {formatUsd(policy.data.budget.perRunUsd)}/run
                  </p>
                </CardBody>
              </Card>
              <Card>
                <CardBody>
                  <p className="mb-1 flex items-center gap-1.5 type-micro-label uppercase text-text-tertiary">
                    <Glyph name="governance/audit" size={12} />
                    Policy version
                  </p>
                  <p className="font-mono type-body-small text-text-primary">
                    v{policy.data.version} · {policy.data.status}
                  </p>
                </CardBody>
              </Card>
            </div>

            <section aria-label="Permission matrix">
              <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                <Glyph name="governance/permission" size={17} />
                Permission matrix
              </h2>
              <PermissionMatrixTable policy={policy.data} />
            </section>

            <section aria-label="Execution levels">
              <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                <Glyph name="governance/safety_boundary" size={17} />
                Execution levels
              </h2>
              <ExecutionLevelSelector
                value={policy.data.defaultExecutionLevel}
                onChange={() =>
                  showToast({
                    title: 'Policy changes draft a new version',
                    description: 'Activation requires an owner and is audited.',
                    tone: 'info',
                  })
                }
                disabled={!can('owner')}
              />
              {!can('owner') && (
                <p className="mt-2 type-caption uppercase text-text-tertiary">
                  Policy changes require owner role (you are {role ?? 'signed out'})
                </p>
              )}
            </section>

            <section aria-label="Approvals and budgets">
              <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                <Glyph name="governance/approval" size={17} />
                Approvals &amp; budgets
              </h2>
              <ApprovalConfigForm policy={policy.data} onPatch={() => showToast({ title: 'Policy edits draft a new version; activate it to apply.', tone: 'info' })} />
            </section>

            <section aria-label="Audit trail">
              <h2 className="mb-2 flex items-center gap-2 type-heading-2 text-text-primary">
                <Glyph name="governance/audit" size={17} />
                Audit trail
              </h2>
              <Card>
                <CardHeader
                  title="Recent governance events"
                  glyph="governance/audit"
                  subtitle="Actor, action, target and outcome — the full trail is queryable and exportable"
                />
                <CardBody>
                  <DataBoundary
                    sectionName="Audit trail"
                    state={queryState(audit, (page) => page.data.length === 0)}
                    empty={
                      <EmptyState
                        glyph="governance/audit"
                        title="No audit events"
                        explanation="Consequential events land here as they happen."
                      />
                    }
                  >
                    {audit.data ? <AuditTimeline events={audit.data.data.slice(0, 12)} /> : <SkeletonRows rows={4} />}
                  </DataBoundary>
                </CardBody>
              </Card>
            </section>
          </div>
        ) : (
          <SkeletonRows rows={5} />
        )}
      </DataBoundary>
    </div>
  );
}
