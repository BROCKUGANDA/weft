'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogBody, DialogHeader } from '../ui/Dialog';
import { Glyph } from '../glyph/Glyph';

interface CommandItem {
  label: string;
  href: string;
  glyph: string;
  group: string;
}

const COMMANDS: CommandItem[] = [
  { label: 'Workspace overview', href: '/home', glyph: 'navigation/foundry', group: 'Navigate' },
  { label: 'Mission Desk', href: '/missions', glyph: 'navigation/loom', group: 'Navigate' },
  { label: 'Agents', href: '/agents', glyph: 'agents/research', group: 'Navigate' },
  { label: 'Workflows', href: '/workflows', glyph: 'workflow/sequence', group: 'Navigate' },
  { label: 'Connector Hall', href: '/connectors', glyph: 'systems/connector', group: 'Navigate' },
  { label: 'Context Library', href: '/context', glyph: 'navigation/library', group: 'Navigate' },
  { label: 'Runs', href: '/runs', glyph: 'navigation/theatre', group: 'Navigate' },
  { label: 'Trace Explorer', href: '/traces', glyph: 'workflow/transform', group: 'Navigate' },
  { label: 'Evaluation Arena', href: '/evaluations', glyph: 'navigation/arena', group: 'Navigate' },
  { label: 'WEFT Guard', href: '/guard', glyph: 'navigation/guard', group: 'Govern' },
  { label: 'Approval inbox', href: '/approvals', glyph: 'governance/approval', group: 'Govern' },
  { label: 'Audit trail', href: '/settings/admin', glyph: 'governance/audit', group: 'Govern' },
  { label: 'Cost intelligence', href: '/usage', glyph: 'systems/database', group: 'Navigate' },
  { label: 'Marketplace', href: '/marketplace', glyph: 'systems/tool', group: 'Navigate' },
  { label: 'Collaboration', href: '/collaboration', glyph: 'agents/synthesis', group: 'Navigate' },
  { label: 'Notifications', href: '/notifications', glyph: 'systems/webhook', group: 'Navigate' },
  { label: 'Preferences', href: '/settings/preferences', glyph: 'navigation/settings', group: 'Settings' },
  { label: 'Organization', href: '/settings/organization', glyph: 'governance/permission', group: 'Settings' },
  { label: 'Admin & policy', href: '/settings/admin', glyph: 'governance/policy', group: 'Settings' },
];

/** Cmd/Ctrl+K command palette over shell navigation. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const router = useRouter();

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((o) => !o);
        setQuery('');
        setHighlight(0);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return COMMANDS;
    return COMMANDS.filter((c) => c.label.toLowerCase().includes(needle));
  }, [query]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Open command palette"
        className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface-raised px-3 type-body-small text-text-tertiary transition-colors dur-micro ease-standard hover:border-border-strong hover:text-text-secondary"
      >
        <Glyph name="workflow/condition" size={13} />
        <span className="hidden sm:inline">Jump to…</span>
        <kbd className="rounded-sm border border-border px-1 font-mono type-diagnostic">⌘K</kbd>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="palette-title" size="md">
        <DialogHeader title="Command palette" titleId="palette-title" onClose={() => setOpen(false)} />
        <DialogBody>
          <input
            id="command-palette-input"
            role="combobox"
            aria-expanded={open}
            aria-controls="command-palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={results[highlight] ? `command-${results[highlight].href}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlight((h) => Math.min(h + 1, results.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlight((h) => Math.max(h - 1, 0));
              } else if (e.key === 'Enter' && results[highlight]) {
                go(results[highlight].href);
              }
            }}
            placeholder="Search pages…"
            aria-label="Search commands"
            className="mb-3 h-9 w-full rounded-md border border-border bg-surface-raised px-3 type-body text-text-primary placeholder:text-text-tertiary focus:border-accent"
          />
          <ul id="command-palette-listbox" role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto">
            {results.length === 0 && (
              <li className="type-body-small text-text-tertiary px-2 py-3">No matching pages.</li>
            )}
            {results.map((item, index) => (
              <li key={item.href}>
                <button
                  id={`command-${item.href}`}
                  role="option"
                  aria-selected={index === highlight}
                  onClick={() => go(item.href)}
                  onMouseEnter={() => setHighlight(index)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 type-body-small text-left transition-colors dur-micro ease-standard ${
                    index === highlight
                      ? 'bg-surface-overlay text-text-primary'
                      : 'text-text-secondary'
                  }`}
                >
                  <Glyph name={item.glyph} size={14} className="text-accent" />
                  {item.label}
                  <span className="ml-auto type-micro-label uppercase text-text-tertiary">
                    {item.group}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </DialogBody>
      </Dialog>
    </>
  );
}
