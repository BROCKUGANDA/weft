'use client';

import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';
import { Button } from '@/components/ui/Button';
import { Toolbar } from '@/components/ui/Toolbar';
import { SearchInput } from '@/components/ui/Pagination';
import { DataBoundary, queryState } from '@/components/ui/DataBoundary';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { useListControls } from '@/lib/use-list-controls';
import { formatRelativeTime } from '@/lib/format';
import { connectivityStore } from '@/lib/connectivity';
import type { Notification } from '@weft/shared-types';
import { useEffect, useState } from 'react';

/**
 * Notification center. The REST contract has NO notification listing endpoint —
 * notifications arrive over the event stream (WS /api/v1/stream). In live mode
 * this page says so honestly; in demo mode it renders labeled fixtures.
 */
export default function NotificationsPage() {
  const demo = connectivityStore.get().demoMode;
  const [items, setItems] = useState<Notification[] | null | undefined>(demo ? null : undefined);

  useEffect(() => {
    if (!demo) return;
    // Demo fixtures are imported lazily to keep them out of the live bundle.
    void import('@/demo/fixtures').then((fx) => setItems(fx.demoNotifications));
  }, [demo]);

  const list = useListControls(items ?? undefined, {
    searchFields: [(n) => n.title, (n) => n.body],
    initialSortKey: 'when',
    initialSortDir: 'desc',
    sorts: [
      { key: 'when', label: 'Time', accessor: (n) => n.createdAt },
      { key: 'severity', label: 'Severity', accessor: (n) => n.severity },
    ],
    filters: [
      {
        key: 'kind',
        label: 'Kind',
        options: [
          { value: 'all', label: 'All kinds' },
          ...['approval', 'run', 'evaluation', 'policy', 'connector', 'comment', 'system'].map((k) => ({
            value: k,
            label: k,
          })),
        ],
        predicate: (n, value) => n.kind === value,
      },
    ],
  });

  if (!demo) {
    return (
      <div className="flex flex-col gap-5">
        <header>
          <h1 className="font-display type-heading-1 text-text-primary">Notifications</h1>
        </header>
        <EmptyState
          glyph="systems/webhook"
          title="Notifications stream over the WebSocket — there is no REST list yet"
          explanation="The current API contract (see @weft/api-contracts) delivers notifications through the realtime stream at /api/v1/stream; no listing endpoint exists, so this console will not invent one. The in-app toasts and the event stream on run pages carry live alerts meanwhile."
          alternative={
            <Link href="/runs" className="type-body-small text-accent underline underline-offset-2">
              Watch live run events
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="font-display type-heading-1 text-text-primary">Notifications</h1>
        <p className="type-body text-text-secondary">Delivery comes from the event stream in production.</p>
      </header>

      <Toolbar
        search={<SearchInput label="notifications" value={list.search} onChange={list.setSearch} placeholder="Search notifications…" />}
        filters={
          <label className="flex flex-col gap-1.5">
            <span className="type-caption uppercase text-text-secondary">Kind</span>
            <select
              aria-label="Kind"
              value={list.filterValues.kind ?? 'all'}
              onChange={(e) => list.setFilter('kind', e.target.value)}
              className="h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body-small text-text-primary"
            >
              {['all', 'approval', 'run', 'evaluation', 'policy', 'connector', 'comment', 'system'].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? 'All kinds' : value}
                </option>
              ))}
            </select>
          </label>
        }
        meta={`${list.total} notification${list.total === 1 ? '' : 's'}`}
      />

      <DataBoundary
        sectionName="Notifications"
        state={queryState({ isPending: items === null, isError: false, error: undefined, data: items ?? undefined }, (data) => data.length === 0)}
        empty={
          <EmptyState
            glyph="states/dormant"
            title="No notifications"
            explanation="You are all caught up."
          />
        }
      >
        <ul className="flex flex-col gap-2">
          {(list.rows as Notification[]).map((notification) => (
            <li
              key={notification.id}
              className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${
                notification.readAt ? 'border-border bg-surface' : 'border-accent/40 bg-accent/5'
              }`}
            >
              <Glyph
                name={
                  notification.severity === 'error'
                    ? 'states/failure'
                    : notification.severity === 'warning'
                      ? 'states/warning'
                      : 'states/processing'
                }
                size={16}
                className={
                  notification.severity === 'error'
                    ? 'mt-0.5 text-critical'
                    : notification.severity === 'warning'
                      ? 'mt-0.5 text-warning'
                      : 'mt-0.5 text-accent'
                }
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="type-body-small font-medium text-text-primary">{notification.title}</p>
                  <Badge glyph="governance/policy">{notification.kind}</Badge>
                  {!notification.readAt && (
                    <span className="type-caption uppercase text-accent">unread</span>
                  )}
                </div>
                <p className="type-body-small text-text-secondary">{notification.body}</p>
              </div>
              <span className="shrink-0 type-caption text-text-tertiary">
                {formatRelativeTime(notification.createdAt)}
              </span>
              {notification.link && (
                <Link href={notification.link} className="shrink-0 self-center type-caption uppercase text-accent underline underline-offset-2">
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      </DataBoundary>
    </div>
  );
}
