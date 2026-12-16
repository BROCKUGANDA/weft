'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { SkeletonRows } from '../ui/Skeleton';
import { OrgSwitcher } from './OrgSwitcher';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { ConnectivityBanner, DemoModeNote } from './ConnectivityBanner';
import { Breadcrumb } from './Breadcrumb';
import { CommandPalette } from './CommandPalette';
import { useTenant } from './tenant-context';
import { useSession } from '@/lib/auth/session-context';
import { useUnsavedGuard } from '@/lib/sync/unsaved-changes';
import { useTheme } from '@/lib/theme';
import { ErrorBoundary } from '../ui/ErrorBoundary';

interface NavItem {
  href: string;
  label: string;
  glyph: string;
}

const NAV: Array<{ section: string; items: NavItem[] }> = [
  {
    section: 'Operate',
    items: [
      { href: '/home', label: 'Home', glyph: 'navigation/foundry' },
      { href: '/missions', label: 'Missions', glyph: 'navigation/loom' },
      { href: '/runs', label: 'Runs', glyph: 'navigation/theatre' },
      { href: '/traces', label: 'Traces', glyph: 'workflow/transform' },
    ],
  },
  {
    section: 'Build',
    items: [
      { href: '/agents', label: 'Agents', glyph: 'agents/research' },
      { href: '/workflows', label: 'Workflows', glyph: 'workflow/sequence' },
      { href: '/connectors', label: 'Connectors', glyph: 'systems/connector' },
      { href: '/context', label: 'Context', glyph: 'navigation/library' },
      { href: '/evaluations', label: 'Evaluations', glyph: 'navigation/arena' },
      { href: '/workspaces', label: 'Workspaces', glyph: 'governance/permission' },
    ],
  },
  {
    section: 'Govern',
    items: [
      { href: '/guard', label: 'WEFT Guard', glyph: 'navigation/guard' },
      { href: '/approvals', label: 'Approvals', glyph: 'governance/approval' },
      { href: '/usage', label: 'Usage', glyph: 'systems/database' },
      { href: '/billing', label: 'Billing', glyph: 'governance/policy' },
    ],
  },
  {
    section: 'Team',
    items: [
      { href: '/marketplace', label: 'Marketplace', glyph: 'systems/tool' },
      { href: '/collaboration', label: 'Collaboration', glyph: 'agents/synthesis' },
      { href: '/notifications', label: 'Notifications', glyph: 'systems/webhook' },
      { href: '/settings/preferences', label: 'Settings', glyph: 'navigation/settings' },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { status, user, role, signOut } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const { guardedPush } = useUnsavedGuard();
  const { theme, setTheme, themes } = useTheme();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/signin');
  }, [status, router]);

  if (status !== 'authenticated') {
    return (
      <div className="mx-auto max-w-md px-4 py-24">
        <SkeletonRows rows={3} />
        <p className="mt-4 type-caption uppercase text-text-tertiary">
          Preparing the console…
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
          <Link href="/home" className="flex items-center gap-2" aria-label="WEFT Studio home">
            <Glyph name="brand/emblem" size={22} className="text-accent" />
            <span className="font-display type-heading-3 text-text-primary">WEFT Studio</span>
          </Link>
          <DemoModeNote />
          <OrgSwitcher />
          <WorkspaceSwitcher />
          <div className="ml-auto flex items-center gap-3">
            <ConnectivityBanner />
            <CommandPalette />
            <label className="sr-only" htmlFor="theme-switch">
              Theme
            </label>
            <select
              id="theme-switch"
              value={theme}
              onChange={(e) => setTheme(e.target.value as typeof theme)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2 type-body-small text-text-primary focus:border-accent"
            >
              {themes.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.label}
                </option>
              ))}
            </select>
            {user && (
              <span className="hidden items-center gap-2 md:inline-flex">
                <span className="type-body-small text-text-secondary">{user.displayName}</span>
                {role && <Badge tone="accent" glyph="governance/permission">{role}</Badge>}
              </span>
            )}
            <Button size="sm" variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <SidebarNav pathname={pathname} guardedPush={guardedPush} />

        <main id="main-content" className="min-w-0 flex-1 px-4 py-5 md:px-6">
          <Breadcrumb />
          <ErrorBoundary sectionName="This page">{children}</ErrorBoundary>
        </main>
      </div>

      <footer className="border-t border-border px-4 py-3 md:px-6">
        <p className="type-caption text-text-tertiary">
          WEFT — the spatial operating system for human-governed AI teams. Console {process.env.NEXT_PUBLIC_WEFT_API_BASE ? 'connected to a configured API' : 'with no API base configured'}.
        </p>
      </footer>
    </div>
  );
}

function SidebarNav({
  pathname,
  guardedPush,
}: {
  pathname: string;
  guardedPush: (href: string) => boolean;
}) {
  return (
    <nav aria-label="Console sections" className="hidden w-56 shrink-0 border-r border-border px-3 py-4 lg:block">
      {NAV.map((group) => (
        <div key={group.section} className="mb-5">
          <h2 className="mb-1.5 px-2 type-micro-label uppercase text-text-tertiary">
            {group.section}
          </h2>
          <ul>
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <a
                    href={item.href}
                    onClick={(e) => {
                      // Route through the unsaved-change guard.
                      e.preventDefault();
                      guardedPush(item.href);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`mb-0.5 flex items-center gap-2.5 rounded-md px-2.5 py-1.5 type-body-small transition-colors dur-micro ease-standard ${
                      active
                        ? 'bg-surface-overlay text-text-primary'
                        : 'text-text-secondary hover:bg-surface-raised hover:text-text-primary'
                    }`}
                  >
                    <Glyph
                      name={item.glyph}
                      size={15}
                      className={active ? 'text-accent' : 'text-text-tertiary'}
                    />
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Re-export for pages that need to route through the guard. */
export { useTenant };
