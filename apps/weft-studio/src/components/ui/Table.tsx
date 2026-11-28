'use client';

import type { ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Render the cell for a row. */
  cell: (row: T) => ReactNode;
  /** Numeric columns render right-aligned with tabular figures. */
  numeric?: boolean;
  sortValue?: (row: T) => string | number | undefined;
  width?: string;
}

export interface TableProps<T> {
  columns: Array<Column<T>>;
  rows: T[];
  /** Stable row key. */
  rowKey: (row: T) => string;
  rowHref?: (row: T) => string;
  selectedKeys?: ReadonlySet<string>;
  onToggleSelect?: (key: string) => void;
  onToggleSelectAll?: () => void;
  caption?: string;
  emptyRow?: ReactNode;
  ariaLabel: string;
}

/**
 * Data table with selection support (bulk actions), sortable headers wired by
 * the parent via aria-sort, and row navigation. Focus styles come from the
 * global focus-visible ring.
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  selectedKeys,
  onToggleSelect,
  onToggleSelectAll,
  caption,
  emptyRow,
  ariaLabel,
}: TableProps<T>) {
  const selectable = Boolean(onToggleSelect);
  const allSelected =
    selectable && rows.length > 0 && rows.every((r) => selectedKeys?.has(rowKey(r)));

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-left">
        {caption && (
          <caption className="type-caption text-text-tertiary [text-align:left] px-3 py-2">
            {caption}
          </caption>
        )}
        <thead>
          <tr className="border-b border-border bg-surface-raised">
            {selectable && (
              <th scope="col" className="w-9 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Select all rows"
                  checked={allSelected}
                  onChange={() => onToggleSelectAll?.()}
                  className="h-4 w-4 accent-[var(--weft-accent)]"
                />
              </th>
            )}
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={column.width ? { width: column.width } : undefined}
                className={`px-3 py-2 type-micro-label uppercase text-text-secondary ${column.numeric ? 'text-right' : ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && emptyRow ? (
            emptyRow
          ) : (
            rows.map((row) => {
              const key = rowKey(row);
              const selected = selectedKeys?.has(key) ?? false;
              return (
                <tr
                  key={key}
                  aria-selected={selectable ? selected : undefined}
                  className={`border-b border-border/60 transition-colors dur-micro ease-standard last:border-b-0 ${
                    selected ? 'bg-accent/10' : 'hover:bg-surface-raised'
                  }`}
                >
                  {selectable && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${key}`}
                        checked={selected}
                        onChange={() => onToggleSelect?.(key)}
                        className="h-4 w-4 accent-[var(--weft-accent)]"
                      />
                    </td>
                  )}
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`px-3 py-2.5 type-body text-text-primary ${column.numeric ? 'text-right font-mono tabular-nums' : ''}`}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Standard "no rows matched" row; page-level empty states use <EmptyState>. */
export function TableEmpty({ colSpan, message, glyph = 'states/dormant' }: { colSpan: number; message: string; glyph?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-8 text-center">
        <span className="inline-flex items-center gap-2 type-body-small text-text-secondary">
          <Glyph name={glyph} size={15} />
          {message}
        </span>
      </td>
    </tr>
  );
}
