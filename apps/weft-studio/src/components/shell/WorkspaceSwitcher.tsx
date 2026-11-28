'use client';

import { useWorkspaces } from '@/lib/api/queries';
import { useTenant } from './tenant-context';
import { Select } from '../ui/Select';
import { Glyph } from '../glyph/Glyph';

export function WorkspaceSwitcher() {
  const { data, isPending, isError } = useWorkspaces();
  const { workspaceId, setWorkspaceId } = useTenant();

  const workspaces = data?.data ?? [];
  const active = workspaces.find((w) => w.id === workspaceId) ?? workspaces[0];

  if (isPending) {
    return <div aria-hidden className="h-9 w-52 animate-pulse rounded-md bg-surface-overlay" />;
  }
  if (isError || workspaces.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 type-caption uppercase text-text-tertiary">
        <Glyph name="states/offline" size={12} />
        No workspaces
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Glyph name="navigation/library" size={15} className="text-text-tertiary" />
      <Select
        label="Workspace"
        hideLabel
        options={workspaces.map((w) => ({ value: w.id, label: w.name }))}
        value={active?.id ?? ''}
        onChange={(e) => setWorkspaceId(e.target.value)}
        className="w-52"
      />
    </div>
  );
}
