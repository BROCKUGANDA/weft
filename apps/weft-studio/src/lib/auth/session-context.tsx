'use client';

/**
 * Session context: current user, role gating and the OIDC redirect placeholder.
 *
 * The flow is wired to the real contract endpoints:
 *   1. redirect to NEXT_PUBLIC_OIDC_AUTHORIZATION_ENDPOINT (sign-in page)
 *   2. exchange the returned code via POST /auth/sessions
 *   3. refresh via POST /auth/sessions/refresh, revoke via POST /auth/sessions/revoke
 * Access tokens stay in memory only; the refresh token is kept in
 * sessionStorage as the least-bad browser storage option and is never rendered.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ORG_ROLE_RANK, type OrgRole } from '@weft/shared-types';
import { apiData, setAuthToken } from '../api/client';
import { routes } from '../api/routes';
import { connectivityStore } from '../connectivity';
import type { Session, UserProfile } from '../api/domain';

type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface SessionContextValue {
  status: SessionStatus;
  user: UserProfile | null;
  session: Session | null;
  /** Highest role the user holds across organizations. */
  role: OrgRole | null;
  can: (requiredRole: OrgRole | 'any') => boolean;
  signIn: (input: { email: string; oidcCode?: string }) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const REFRESH_KEY = 'weft.studio.refreshToken';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const mounted = useRef(true);

  const loadProfile = useCallback(async (activeSession: Session | null) => {
    setAuthToken(activeSession?.accessToken ?? null);
    if (!activeSession) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    try {
      const profile = await apiData<UserProfile>(routes.auth.me());
      if (!mounted.current) return;
      setUser(profile);
      setStatus('authenticated');
    } catch {
      if (!mounted.current) return;
      // A profile that cannot be loaded is treated as signed out; the shell
      // then offers the sign-in flow instead of a broken authenticated view.
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const bootstrap = async () => {
      if (connectivityStore.get().demoMode) {
        // Demo mode signs in with the bundled demo user, clearly labeled in the UI.
        try {
          const demoSession = await apiData<Session>(routes.auth.createSession(), { email: 'demo@weft' });
          if (!mounted.current) return;
          setSession(demoSession);
          await loadProfile(demoSession);
        } catch {
          setStatus('unauthenticated');
        }
        return;
      }
      const refreshToken = typeof window !== 'undefined' ? window.sessionStorage.getItem(REFRESH_KEY) : null;
      if (!refreshToken) {
        setStatus('unauthenticated');
        return;
      }
      try {
        const refreshed = await apiData<Session>(routes.auth.refresh(), { refreshToken });
        if (!mounted.current) return;
        window.sessionStorage.setItem(REFRESH_KEY, refreshed.refreshToken);
        setSession(refreshed);
        await loadProfile(refreshed);
      } catch {
        if (!mounted.current) return;
        window.sessionStorage.removeItem(REFRESH_KEY);
        setStatus('unauthenticated');
      }
    };
    void bootstrap();
    return () => {
      mounted.current = false;
    };
  }, [loadProfile]);

  const signIn = useCallback(
    async (input: { email: string; oidcCode?: string }) => {
      const created = await apiData<Session>(routes.auth.createSession(), input);
      window.sessionStorage.setItem(REFRESH_KEY, created.refreshToken);
      setSession(created);
      await loadProfile(created);
    },
    [loadProfile],
  );

  const signOut = useCallback(async () => {
    try {
      await apiData(routes.auth.revoke());
    } catch {
      // Revocation failing must not trap the user in the session.
    }
    window.sessionStorage.removeItem(REFRESH_KEY);
    setSession(null);
    await loadProfile(null);
  }, [loadProfile]);

  const refresh = useCallback(async () => {
    if (!session) return;
    const refreshed = await apiData<Session>(routes.auth.refresh(), { refreshToken: session.refreshToken });
    window.sessionStorage.setItem(REFRESH_KEY, refreshed.refreshToken);
    setSession(refreshed);
    await loadProfile(refreshed);
  }, [session, loadProfile]);

  const role: OrgRole | null = useMemo(() => {
    if (!user) return null;
    let best: OrgRole = 'viewer';
    for (const membership of user.memberships) {
      if (ORG_ROLE_RANK[membership.role] > ORG_ROLE_RANK[best]) best = membership.role;
    }
    return best;
  }, [user]);

  const can = useCallback(
    (requiredRole: OrgRole | 'any') => {
      if (requiredRole === 'any') return true;
      if (!role) return false;
      return ORG_ROLE_RANK[role] >= ORG_ROLE_RANK[requiredRole];
    },
    [role],
  );

  const value = useMemo(
    () => ({ status, user, session, role, can, signIn, signOut, refresh }),
    [status, user, session, role, can, signIn, signOut, refresh],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}

/** OIDC redirect placeholder — builds the provider authorization URL. */
export function oidcAuthorizationUrl(returnTo: string): string | null {
  const endpoint = process.env.NEXT_PUBLIC_OIDC_AUTHORIZATION_ENDPOINT;
  const clientId = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID;
  if (!endpoint || !clientId) return null;
  const url = new URL(endpoint);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', `${window.location.origin}/signin`);
  url.searchParams.set('state', returnTo);
  return url.toString();
}
