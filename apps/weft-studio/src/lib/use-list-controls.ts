'use client';

/**
 * Client-side list controls: search, sort, filter, pagination.
 *
 * The WEFT API supports the same controls server-side (paginationQuerySchema);
 * this hook applies them over an already-fetched page so every table behaves
 * identically in demo mode, e2e interception and live mode.
 */

import { useMemo, useState } from 'react';

export interface ListSort<T> {
  key: string;
  label: string;
  accessor: (item: T) => string | number | undefined;
}

export interface ListFilter<T> {
  key: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  predicate: (item: T, value: string) => boolean;
}

export interface UseListControlsOptions<T> {
  searchFields: Array<(item: T) => string | undefined>;
  sorts?: Array<ListSort<T>>;
  filters?: Array<ListFilter<T>>;
  initialSortKey?: string;
  initialSortDir?: 'asc' | 'desc';
  pageSize?: number;
}

export function useListControls<T>(
  items: T[] | undefined,
  {
    searchFields,
    sorts = [],
    filters = [],
    initialSortKey,
    initialSortDir = 'asc',
    pageSize = 10,
  }: UseListControlsOptions<T>,
) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState(initialSortKey ?? sorts[0]?.key ?? '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialSortDir);
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [page, setPage] = useState(0);

  const searched = useMemo(() => {
    const all = items ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((item) =>
      searchFields.some((field) => (field(item) ?? '').toLowerCase().includes(needle)),
    );
  }, [items, search, searchFields]);

  const filtered = useMemo(() => {
    let rows = searched;
    for (const filter of filters) {
      const value = filterValues[filter.key];
      if (!value || value === 'all') continue;
      rows = rows.filter((item) => filter.predicate(item, value));
    }
    return rows;
  }, [searched, filters, filterValues]);

  const sorted = useMemo(() => {
    const sort = sorts.find((s) => s.key === sortKey);
    if (!sort) return filtered;
    const rows = [...filtered];
    rows.sort((a, b) => {
      const av = sort.accessor(a);
      const bv = sort.accessor(b);
      if (av === undefined && bv === undefined) return 0;
      if (av === undefined) return 1;
      if (bv === undefined) return -1;
      let result = 0;
      if (typeof av === 'number' && typeof bv === 'number') result = av - bv;
      else result = String(av).localeCompare(String(bv), 'en', { numeric: true });
      return sortDir === 'asc' ? result : -result;
    });
    return rows;
  }, [filtered, sorts, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const paged = useMemo(
    () => sorted.slice(safePage * pageSize, safePage * pageSize + pageSize),
    [sorted, safePage, pageSize],
  );

  const activeFilterCount = Object.values(filterValues).filter((v) => v && v !== 'all').length;

  return {
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setPage(0);
    },
    sortKey,
    sortDir,
    toggleSort: (key: string) => {
      if (key === sortKey) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortKey(key);
        setSortDir('asc');
      }
    },
    filterValues,
    setFilter: (key: string, value: string) => {
      setFilterValues((prev) => ({ ...prev, [key]: value }));
      setPage(0);
    },
    activeFilterCount,
    clearFilters: () => setFilterValues({}),
    filters,
    page: safePage,
    pageCount,
    setPage,
    pageSize,
    total: sorted.length,
    rows: paged,
    hasData: (items?.length ?? 0) > 0,
  };
}
