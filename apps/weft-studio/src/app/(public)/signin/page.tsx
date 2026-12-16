'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { useSession, oidcAuthorizationUrl } from '@/lib/auth/session-context';
import { isBackendUnavailable, isApiError } from '@/lib/api/client';
import { captureError } from '@/lib/telemetry';

function SignInForm() {
  const { signIn } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  // Until hydration attaches onSubmit, a native submit would GET the
  // credentials into the URL. Keep the form inert until mounted.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldError(undefined);
    setFormError(null);
    setOffline(false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setFieldError('Enter a valid work email address');
      return;
    }
    setBusy(true);
    try {
      await signIn({ email });
      const returnTo = searchParams.get('returnTo') ?? '/home';
      router.replace(returnTo.startsWith('/') ? returnTo : '/home');
    } catch (error) {
      setBusy(false);
      if (isBackendUnavailable(error)) {
        setOffline(true);
      } else {
        setFormError(
          isApiError(error)
            ? `${error.message} (correlation ${error.correlationId})`
            : 'Sign-in failed. Try again.',
        );
      }
      captureError(error, { route: '/signin' });
    }
  };

  const oidcUrl = typeof window !== 'undefined' ? oidcAuthorizationUrl(searchParams.get('returnTo') ?? '/home') : null;

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <div className="mb-8 flex items-center gap-3">
        <Glyph name="brand/emblem" size={34} className="text-accent" />
        <div>
          <h1 className="font-display type-heading-1 text-text-primary">Sign in to WEFT Studio</h1>
          <p className="type-body-small text-text-secondary">
            The console for human-governed AI teams.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-border bg-surface p-5">
        {oidcUrl && (
          <a
            href={oidcUrl}
            className="mb-4 flex h-10 w-full items-center justify-center gap-2 rounded-md border border-border type-body text-text-primary transition-colors dur-micro ease-standard hover:border-border-strong"
          >
            <Glyph name="governance/permission" size={15} className="text-accent" />
            Continue with your identity provider
          </a>
        )}
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Input
            label="Work email"
            type="email"
            name="email"
            autoComplete="email"
            required
            disabled={!hydrated}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError}
          />
          <Input
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            disabled={!hydrated}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {offline && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2.5" role="alert">
              <Glyph name="states/offline" size={15} className="mt-0.5 shrink-0 text-warning" />
              <p className="type-body-small text-text-secondary">
                The WEFT backend is unreachable, so sign-in cannot complete right now. Retry below
                when your API gateway is running.
              </p>
            </div>
          )}
          {formError && (
            <p role="alert" className="type-body-small text-critical">
              {formError}
            </p>
          )}
          <Button type="submit" variant="primary" loading={busy} disabled={!hydrated} glyph="governance/permission">
            Sign in
          </Button>
        </form>
      </div>

      <p className="mt-5 type-body-small text-text-secondary">
        New organization?{' '}
        <Link href="/register" className="text-accent underline underline-offset-2">
          Create one
        </Link>
        . Returning to the overview?{' '}
        <Link href="/" className="text-accent underline underline-offset-2">
          Back to the console overview
        </Link>
        .
      </p>
    </div>
  );
}

/** Suspense boundary keeps useSearchParams compatible with static prerendering. */
export default function SignInPage() {
  return (
    <Suspense fallback={<div className="type-body text-text-secondary">Loading sign-in…</div>}>
      <SignInForm />
    </Suspense>
  );
}
