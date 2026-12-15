import { SkeletonRows } from '@/components/ui/Skeleton';

export default function ConsoleLoading() {
  return (
    <div className="flex flex-col gap-5">
      <div aria-hidden className="flex flex-col gap-2">
        <div className="h-8 w-48 animate-pulse rounded-md bg-surface-overlay" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-surface-overlay" />
      </div>
      <SkeletonRows rows={6} />
    </div>
  );
}
