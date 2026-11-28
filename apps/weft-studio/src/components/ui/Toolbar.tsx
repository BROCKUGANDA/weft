import type { ReactNode } from 'react';

/**
 * Toolbar region for list pages: title block on the left, search + filters in
 * the middle, primary actions on the right. Semantic <toolbar> grouping via
 * role="toolbar" where controls exist.
 */
export function Toolbar({
  search,
  filters,
  actions,
  meta,
}: {
  search?: ReactNode;
  filters?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          {search}
          {filters}
        </div>
        {actions && (
          <div role="toolbar" aria-label="List actions" className="flex items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      {meta && <div className="type-caption text-text-tertiary">{meta}</div>}
    </div>
  );
}
