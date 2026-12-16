'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import { isBackendUnavailable, isApiError } from '@/lib/api/client';
import { apiData } from '@/lib/api/client';
import { routes } from '@/lib/api/routes';
import { captureError } from '@/lib/telemetry';
import { useSession } from '@/lib/auth/session-context';

/**
 * Registration = create the first organization for a new tenant. The endpoint
 * is the real contract route POST /organizations; the console never pretends a
 * backend exists when it does not.
 */
export default function RegisterPage() {
  const router = useRouter();
  const { signIn } = useSession();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  // Until hydration attaches onSubmit, a native submit would GET the field
  // values into the URL. Keep the form inert until mounted.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Organization name must be at least 2 characters';
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) {
      next.slug = 'Slug: lowercase letters, digits and hyphens (2–63 chars)';
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail)) next.contactEmail = 'Enter a valid email';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setOffline(false);
    if (!validate()) return;
    setBusy(true);
    try {
      await apiData(routes.organizations.create(), {
        name: name.trim(),
        slug,
        settings: {
          defaultExecutionLevel: 'review',
          defaultRunMode: 'simulation',
          retentionDays: 90,
          requireApprovalForLevel: { execute: true },
          allowedProviders: [],
          emergencyStopActive: false,
        },
      });
      if (contactEmail) {
        // Best-effort sign-in for the person registering (real endpoint).
        await signIn({ email: contactEmail }).catch(() => undefined);
      }
      router.replace('/home');
    } catch (error) {
      setBusy(false);
      if (isBackendUnavailable(error)) setOffline(true);
      else if (isApiError(error)) setFormError(`${error.message} (correlation ${error.correlationId})`);
      else setFormError('Registration failed. Try again.');
      captureError(error, { route: '/register' });
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <div className="mb-8 flex items-center gap-3">
        <Glyph name="brand/monogram" size={34} className="text-accent" />
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Create your organization</h1>
          <p className="type-body-small text-text-secondary">
            One organization hosts your workspaces, agents and policy.
          </p>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
        <Input
          label="Organization name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          required
          disabled={!hydrated}
          hint="Shown across the console."
        />
        <Input
          label="Slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          error={errors.slug}
          required
          disabled={!hydrated}
          hint="Used in URLs and exports, e.g. azimara-robotics."
        />
        <Input
          label="Your work email"
          type="email"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
          error={errors.contactEmail}
          required
          disabled={!hydrated}
        />
        <Textarea
          label="What will this organization run? (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={!hydrated}
          hint="Helps reviewers later; not sent to the model."
        />
        {offline && (
          <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5" role="alert">
            <Glyph name="states/offline" size={15} className="mt-0.5 shrink-0 text-warning" />
            <p className="type-body-small text-text-secondary">
              The WEFT backend is unreachable. Registration needs the API — retry when it is up.
            </p>
          </div>
        )}
        {formError && (
          <p role="alert" className="type-body-small text-critical">
            {formError}
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy} disabled={!hydrated} glyph="governance/permission">
          Create organization
        </Button>
      </form>
      <p className="mt-5 type-body-small text-text-secondary">
        Already have access?{' '}
        <Link href="/signin" className="text-accent underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </div>
  );
}
