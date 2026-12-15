import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';

export default function ConsoleNotFound() {
  return (
    <EmptyState
      glyph="navigation/loom"
      title="Page not found"
      explanation="This console page does not exist or has moved."
      primaryAction={
        <Link
          href="/home"
          className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-4 type-body-small font-medium text-background hover:brightness-110"
        >
          Go to workspace overview
        </Link>
      }
    />
  );
}
