'use client';

import { useTheme } from '@/lib/theme';
import { Glyph } from '@/components/glyph/Glyph';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DEMO_MODE } from '@/lib/connectivity';
import { DEMO_MODE_LABEL } from '@/demo/label';
import { useSession } from '@/lib/auth/session-context';
import { Badge } from '@/components/ui/Badge';

export default function PreferencesPage() {
  const { theme, setTheme, themes } = useTheme();
  const { user, role } = useSession();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Preferences</h1>
        <p className="type-body text-text-secondary">
          Theme and session preferences for this browser. Nothing here changes platform policy.
        </p>
      </header>

      <Card>
        <CardHeader title="Theme" glyph="navigation/settings" subtitle="Switching is instant and persists for this browser" />
        <CardBody>
          <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">
            {themes.map((t) => (
              <button
                key={t.name}
                type="button"
                role="radio"
                aria-checked={theme === t.name}
                onClick={() => setTheme(t.name)}
                className={`rounded-lg border px-4 py-4 text-left transition-colors dur-micro ease-standard ${
                  theme === t.name ? 'border-accent bg-accent/10' : 'border-border hover:border-border-strong'
                }`}
              >
                <span className="mb-1 flex items-center gap-2 type-body-small font-medium text-text-primary">
                  <Glyph name="navigation/settings" size={14} />
                  {t.label}
                </span>
                <span className="type-body-small text-text-secondary">
                  {t.name === 'obsidian-loom'
                    ? 'Default dark — the studio at night.'
                    : t.name === 'porcelain-studio'
                      ? 'Light studio for bright rooms.'
                      : 'High-contrast mode for accessibility.'}
                </span>
              </button>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Motion & accessibility" glyph="states/processing" subtitle="Token durations honor your system setting" />
        <CardBody>
          <p className="type-body-small text-text-secondary">
            All transitions use the design-token durations and easings. When your operating system
            requests reduced motion, the console collapses animations automatically — there is no
            separate toggle to get wrong.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Session" glyph="governance/permission" subtitle="Who you are signed in as" />
        <CardBody className="flex flex-col gap-2">
          {user ? (
            <>
              <p className="type-body text-text-primary">
                {user.displayName} · <span className="text-text-secondary">{user.email}</span>
              </p>
              <div className="flex items-center gap-2">
                <Badge glyph="governance/permission">highest role: {role}</Badge>
                {DEMO_MODE && (
                  <Badge tone="warning" glyph="states/warning">
                    {DEMO_MODE_LABEL} mode — signed in as the demo user
                  </Badge>
                )}
              </div>
            </>
          ) : (
            <p className="type-body-small text-text-tertiary">Not signed in.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
