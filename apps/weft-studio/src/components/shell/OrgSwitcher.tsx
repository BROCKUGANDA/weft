'use client';

import { useOrganizations } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/session-context';
import { useTenant } from './tenant-context';
import { Select } from '../ui/Select';
import { Glyph } from '../glyph/Glyph';

export function OrgSwitcher() {
  const { data, isPending, isError } = useOrganizations();
  const { organizationId, setOrganizationId } = useTenant();
  const { user } = useSession();

  const orgs = data?.data ?? [];
  const active = orgs.find((o) => o.id === organizationId) ?? orgs[0];

  if (isPending) {
    return <div aria-hidden className="h-9 w-48 animate-pulse rounded-md bg-surface-overlay" />;
  }
  if (isError || orgs.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 type-caption uppercase text-text-tertiary">
        <Glyph name="states/offline" size={12} />
        No organizations
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Glyph name="governance/permission" size={15} className="text-text-tertiary" />
      <Select
        label="Organization"
        hideLabel
        options={orgs.map((org) => ({
          value: org.id,
          label: `${org.name}${user ? roleSuffix(user, org.id) : ''}`,
        }))}
        value={active?.id ?? ''}
        onChange={(e) => setOrganizationId(e.target.value)}
        className="w-48"
      />
    </div>
  );
}

function roleSuffix(
  user: { memberships: Array<{ organization: { id: string }; role: string }> },
  orgId: string,
): string {
  const membership = user.memberships.find((m) => m.organization.id === orgId);
  return membership ? ` — ${membership.role}` : '';
}
