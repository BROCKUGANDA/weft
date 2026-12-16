'use client';

import { useState } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Table, TableEmpty } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { useMe, useMembers, useOrganizations, useUpdateOrganization, useChangeMemberRole } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useTenant } from '@/components/shell/tenant-context';
import { useToast } from '@/components/ui/Toast';
import { isApiError } from '@/lib/api/client';
import { formatDateTime } from '@/lib/format';

const ROLES = ['owner', 'admin', 'operator', 'reviewer', 'viewer'] as const;

export default function OrganizationSettingsPage() {
  const { user } = useSession();
  const { organizationId } = useTenant();
  const orgs = useOrganizations();
  const org = (orgs.data?.data ?? []).find((o) => o.id === organizationId) ?? orgs.data?.data?.[0];
  const members = useMembers(org?.id);
  const update = useUpdateOrganization(org?.id ?? '');
  const changeRole = useChangeMemberRole(org?.id ?? '');
  const { showToast } = useToast();
  const { can, role } = useSession();
  const [name, setName] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Organization</h1>
        <p className="type-body text-text-secondary">
          Settings and membership. Role changes require admin and take effect on next sign-in.
        </p>
      </header>

      <DataBoundary
        sectionName="Organization"
        state={queryState(orgs)}
        empty={
          <EmptyState
            glyph="governance/permission"
            title="No organization selected"
            explanation="Your account has no memberships yet."
          />
        }
      >
        {org && (
          <>
            <Card>
              <CardHeader title="Profile" glyph="governance/permission" subtitle={`slug: ${org.slug}`} />
              <CardBody>
                <div className="flex flex-wrap items-end gap-3">
                  <Input
                    label="Name"
                    value={name ?? org.name}
                    onChange={(event) => setName(event.target.value)}
                    disabled={!can('admin')}
                  />
                  <Button
                    variant="secondary"
                    glyph="states/success"
                    loading={update.isPending}
                    disabled={!can('admin') || (name ?? org.name) === org.name}
                    title={can('admin') ? undefined : `Updates require admin (you are ${role ?? 'signed out'})`}
                    onClick={async () => {
                      try {
                        await update.mutateAsync({});
                        showToast({ title: 'Organization updated', tone: 'success' });
                      } catch (error) {
                        showToast({ title: 'Update failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                      }
                    }}
                  >
                    Save
                  </Button>
                </div>
                <p className="mt-2 type-caption text-text-tertiary">
                  Created {formatDateTime(org.createdAt)} · retention {org.settings.retentionDays} days
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Members"
                glyph="agents/synthesis"
                subtitle={`${members.data?.data?.length ?? 0} members`}
              />
              <CardBody>
                <DataBoundary
                  sectionName="Members"
                  state={queryState(members, (page) => page.data.length === 0)}
                  empty={<EmptyState glyph="agents/synthesis" title="No members" explanation="Invite teammates from the admin settings." />}
                >
                  <Table
                    ariaLabel="Organization members"
                    rowKey={(m) => m.id}
                    rows={members.data?.data ?? []}
                    columns={[
                      { key: 'user', header: 'Member', cell: (m) => (
                        <span className="inline-flex items-center gap-2">
                          <Glyph name="governance/permission" size={13} className="text-accent" />
                          {m.userId}
                          {m.userId === user?.id && <Badge>you</Badge>}
                        </span>
                      ) },
                      {
                        key: 'role',
                        header: 'Role',
                        cell: (m) =>
                          can('admin') ? (
                            <Select
                              label="Role"
                              hideLabel
                              options={ROLES.map((r) => ({ value: r, label: r }))}
                              value={m.role}
                              className="h-8"
                              onChange={async (e) => {
                                try {
                                  await changeRole.mutateAsync({ membershipId: m.id, role: e.target.value });
                                  showToast({ title: `Role updated to ${e.target.value}`, tone: 'success' });
                                } catch (error) {
                                  showToast({ title: 'Role change failed', correlationId: isApiError(error) ? error.correlationId : undefined, tone: 'error' });
                                }
                              }}
                            />
                          ) : (
                            <Badge glyph="governance/permission">{m.role}</Badge>
                          ),
                      },
                      { key: 'since', header: 'Member since', cell: (m) => formatDateTime(m.createdAt) },
                    ]}
                    emptyRow={<TableEmpty colSpan={3} message="No members." />}
                  />
                </DataBoundary>
              </CardBody>
            </Card>
          </>
        )}
      </DataBoundary>
    </div>
  );
}
