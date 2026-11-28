'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

export interface TabItem {
  id: string;
  label: string;
  glyph?: string;
  badge?: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  active: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}

/**
 * ARIA tabs with roving tabindex and arrow-key navigation. Panels are rendered
 * by the parent (controlled), keyed off `active`.
 */
export function Tabs({ items, active, onChange, ariaLabel }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const moveFocus = useCallback(
    (direction: 1 | -1) => {
      const currentIndex = items.findIndex((t) => t.id === active);
      const next = items[(currentIndex + direction + items.length) % items.length];
      if (!next) return;
      onChange(next.id);
      requestAnimationFrame(() => {
        listRef.current
          ?.querySelector<HTMLButtonElement>(`[data-tab-id="${next.id}"]`)
          ?.focus();
      });
    },
    [items, active, onChange],
  );

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1 border-b border-border"
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          moveFocus(1);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          moveFocus(-1);
        }
      }}
    >
      {items.map((item) => {
        const selected = item.id === active;
        return (
          <button
            key={item.id}
            data-tab-id={item.id}
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={selected}
            aria-controls={`panel-${item.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-t-md border-b-2 px-3 py-2 type-body-small transition-colors dur-micro ease-standard ${
              selected
                ? 'border-accent text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {item.glyph && <Glyph name={item.glyph} size={14} />}
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  id,
  active,
  children,
}: {
  id: string;
  active: string;
  children: ReactNode;
}) {
  if (id !== active) return null;
  return (
    <div
      role="tabpanel"
      id={`panel-${id}`}
      aria-labelledby={`tab-${id}`}
      tabIndex={0}
      className="pt-4"
    >
      {children}
    </div>
  );
}

/** Convenience stateful wrapper for simple use cases. */
export function useTabs(initial: string) {
  const [active, setActive] = useState(initial);
  return { active, setActive };
}
