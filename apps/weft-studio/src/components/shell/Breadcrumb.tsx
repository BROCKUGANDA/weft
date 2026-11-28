'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Glyph } from '../glyph/Glyph';

const LABELS: Record<string, string> = {
  home: 'Home',
  workspaces: 'Workspaces',
  missions: 'Missions',
  agents: 'Agents',
  workflows: 'Workflows',
  connectors: 'Connectors',
  context: 'Context Library',
  runs: 'Runs',
  traces: 'Traces',
  replays: 'Replays',
  evaluations: 'Evaluations',
  guard: 'WEFT Guard',
  approvals: 'Approvals',
  usage: 'Usage',
  marketplace: 'Marketplace',
  collaboration: 'Collaboration',
  notifications: 'Notifications',
  settings: 'Settings',
  preferences: 'Preferences',
  organization: 'Organization',
  admin: 'Admin',
  features: 'Features',
  architecture: 'Architecture',
  security: 'Security',
  docs: 'Docs',
  signin: 'Sign in',
  register: 'Register',
};

/** Segment-based breadcrumb; identifiers are shortened but preserved. */
export function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length <= 1) return null;

  let href = '';
  const crumbs = segments.map((segment, index) => {
    href += `/${segment}`;
    const label =
      LABELS[segment] ??
      (/^[a-z]{2,8}_/.test(segment)
        ? `${segment.slice(0, segment.indexOf('_'))}…${segment.slice(-4)}`
        : segment);
    return { href, label, last: index === segments.length - 1 };
  });

  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5">
        {crumbs.map((crumb) => (
          <li key={crumb.href} className="flex items-center gap-1.5">
            {crumb.last ? (
              <span aria-current="page" className="type-body-small text-text-primary">
                {crumb.label}
              </span>
            ) : (
              <Link
                href={crumb.href}
                className="type-body-small text-text-tertiary transition-colors dur-micro ease-standard hover:text-text-primary"
              >
                {crumb.label}
              </Link>
            )}
            {!crumb.last && (
              <Glyph name="workflow/branch" size={9} className="text-text-tertiary" />
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
