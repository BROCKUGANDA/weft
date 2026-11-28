import Link from 'next/link';
import { Glyph } from '@/components/glyph/Glyph';

const PILLARS = [
  {
    glyph: 'navigation/loom',
    title: 'Mission Desk',
    body: 'Compose an objective, constraints, budget and risk profile. Planning walks seven explicit stages — you see stage order, never invented percentages.',
    href: '/missions',
  },
  {
    glyph: 'agents/research',
    title: 'Agent Registry',
    body: 'Versioned agent identities: model settings, tool allow-lists, context and memory policy, limits — each change is a new draft version, publishable by an admin.',
    href: '/agents',
  },
  {
    glyph: 'workflow/sequence',
    title: 'Workflow Editor',
    body: 'Typed graphs. Incompatible connections are refused with a reason, not silently ignored — every edge expresses a real dependency.',
    href: '/workflows',
  },
  {
    glyph: 'navigation/guard',
    title: 'WEFT Guard',
    body: 'Execution levels, permission matrix, budgets, approval config and a deliberate emergency stop. The policy engine is the only path to consequential operations.',
    href: '/guard',
  },
  {
    glyph: 'navigation/theatre',
    title: 'Run Theatre & Traces',
    body: 'Live runs with event streams, swim-lane trace timelines, redacted payload inspection and replay from retryable checkpoints.',
    href: '/runs',
  },
  {
    glyph: 'navigation/arena',
    title: 'Evaluation Arena',
    body: 'Compare agent versions against adversarial scenario suites with a full score matrix, evidence inspection and cost comparison.',
    href: '/evaluations',
  },
];

const FACTS = [
  { glyph: 'governance/approval', label: 'Approvals bind to an operation fingerprint' },
  { glyph: 'states/success', label: 'Every event is a sequenced envelope from the runtime' },
  { glyph: 'governance/audit', label: 'Full audit trail per organization' },
  { glyph: 'governance/safety_boundary', label: 'Execution levels: observe → prepare → review → execute' },
];

export default function OverviewPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 md:px-6">
      <header className="mb-14">
        <div className="mb-6 flex items-center gap-3">
          <Glyph name="brand/emblem" size={40} className="text-accent" />
          <div>
            <p className="type-micro-label uppercase text-text-tertiary">WEFT Studio</p>
            <h1 className="font-display type-display-l text-text-primary">
              The web console for human-governed AI teams
            </h1>
          </div>
        </div>
        <p className="max-w-2xl type-body-large text-text-secondary">
          WEFT orchestrates AI agent teams through typed workflows, explicit execution
          levels and a governance layer that keeps humans in command. This console is the
          operational surface: compose missions, edit agents and graphs, watch real runs,
          and enforce policy.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/signin"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-5 type-body font-medium text-background transition-all dur-micro ease-standard hover:brightness-110"
          >
            <Glyph name="governance/permission" size={15} />
            Sign in to the console
          </Link>
          <Link
            href="/docs"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-5 type-body text-text-primary transition-colors dur-micro ease-standard hover:border-border-strong"
          >
            Read the docs
          </Link>
        </div>
      </header>

      <section aria-label="Console capabilities" className="mb-14">
        <h2 className="mb-5 type-heading-1 text-text-primary">What lives in the console</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((pillar) => (
            <Link
              key={pillar.title}
              href={pillar.href}
              className="group rounded-lg border border-border bg-surface p-5 transition-colors dur-micro ease-standard hover:border-border-strong"
            >
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-surface-raised text-accent">
                <Glyph name={pillar.glyph} size={20} />
              </span>
              <h3 className="mb-1.5 type-heading-3 text-text-primary">{pillar.title}</h3>
              <p className="type-body-small text-text-secondary">{pillar.body}</p>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Platform guarantees" className="mb-14">
        <h2 className="mb-5 type-heading-1 text-text-primary">Non-negotiables</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FACTS.map((fact) => (
            <li
              key={fact.label}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3"
            >
              <Glyph name={fact.glyph} size={17} className="text-success" />
              <span className="type-body text-text-primary">{fact.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Learn more" className="flex flex-wrap gap-3">
        {[
          { href: '/features', label: 'Feature tour', glyph: 'navigation/theatre' },
          { href: '/architecture', label: 'Architecture', glyph: 'workflow/parallel' },
          { href: '/security', label: 'Security model', glyph: 'governance/lock' },
        ].map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 type-body-small text-text-secondary transition-colors dur-micro ease-standard hover:text-text-primary hover:border-border-strong"
          >
            <Glyph name={card.glyph} size={15} className="text-accent" />
            {card.label}
          </Link>
        ))}
      </section>
    </div>
  );
}
