import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';

export default function RootNotFound() {
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <Glyph name="navigation/loom" size={40} className="text-text-tertiary" />
      <h1 className="font-display type-heading-1 text-text-primary">Page not found</h1>
      <p className="max-w-md type-body text-text-secondary">
        This WEFT Studio page does not exist or has moved.
      </p>
      <Link
        href="/home"
        className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110"
      >
        Go to workspace overview
      </Link>
    </main>
  );
}
