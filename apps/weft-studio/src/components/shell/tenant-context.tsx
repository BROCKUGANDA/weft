'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Tenant selection (organization + workspace). Persisted per browser; every
 * page reads it for scoping its actions. Selections never grant anything by
 * themselves — the API re-checks roles server-side.
 */

interface TenantValue {
  organizationId: string | null;
  setOrganizationId: (id: string) => void;
  workspaceId: string | null;
  setWorkspaceId: (id: string) => void;
}

const TenantContext = createContext<TenantValue | null>(null);

const ORG_KEY = 'weft.studio.organizationId';
const WSP_KEY = 'weft.studio.workspaceId';

export function TenantProvider({ children }: { children: ReactNode }) {
  const [organizationId, setOrganizationIdState] = useState<string | null>(null);
  const [workspaceId, setWorkspaceIdState] = useState<string | null>(null);

  useEffect(() => {
    setOrganizationIdState(window.localStorage.getItem(ORG_KEY));
    setWorkspaceIdState(window.localStorage.getItem(WSP_KEY));
  }, []);

  const value = useMemo<TenantValue>(
    () => ({
      organizationId,
      setOrganizationId: (id: string) => {
        setOrganizationIdState(id);
        window.localStorage.setItem(ORG_KEY, id);
      },
      workspaceId,
      setWorkspaceId: (id: string) => {
        setWorkspaceIdState(id);
        window.localStorage.setItem(WSP_KEY, id);
      },
    }),
    [organizationId, workspaceId],
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant(): TenantValue {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used inside <TenantProvider>');
  return ctx;
}
