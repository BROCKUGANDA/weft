'use client';

import { Button } from './Button';
import { Select } from './Select';

/**
 * Pagination controls. Page count comes from real fetched data; the control is
 * hidden entirely when there is a single page.
 */
export function Pagination({
  page,
  pageCount,
  setPage,
  total,
  pageSize,
  label,
}: {
  page: number;
  pageCount: number;
  setPage: (page: number) => void;
  total: number;
  pageSize: number;
  label: string;
}) {
  if (pageCount <= 1 && total <= pageSize) {
    if (total === 0) return null;
    return (
      <p className="type-caption text-text-tertiary">
        {total} {total === 1 ? 'item' : 'items'}
      </p>
    );
  }
  const first = page * pageSize + 1;
  const last = Math.min(total, (page + 1) * pageSize);
  return (
    <nav aria-label={`Pagination for ${label}`} className="flex items-center gap-3">
      <p className="type-caption text-text-tertiary">
        Showing <span className="font-mono tabular-nums text-text-secondary">{first}–{last}</span> of{' '}
        <span className="font-mono tabular-nums text-text-secondary">{total}</span>
      </p>
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => setPage(page - 1)} disabled={page === 0}>
          Previous
        </Button>
        <span aria-current="page" className="type-caption text-text-secondary">
          Page <span className="font-mono tabular-nums">{page + 1}</span> /{' '}
          <span className="font-mono tabular-nums">{pageCount}</span>
        </span>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setPage(page + 1)}
          disabled={page >= pageCount - 1}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`search-${label.replace(/\W+/g, '-').toLowerCase()}`} className="type-caption uppercase text-text-secondary">
        Search
      </label>
      <input
        id={`search-${label.replace(/\W+/g, '-').toLowerCase()}`}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-56 rounded-md border border-border bg-surface-raised px-3 type-body text-text-primary placeholder:text-text-tertiary transition-colors dur-micro ease-standard hover:border-border-strong focus:border-accent"
      />
    </div>
  );
}

export { Select as FilterSelect };
