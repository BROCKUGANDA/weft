import { Glyph } from '@/components/glyph/Glyph';

export const metadata = { title: 'Docs' };

const SECTIONS = [
  {
    glyph: 'navigation/loom',
    title: 'Getting started',
    items: [
      'Sign in with your organization account (OIDC).',
      'Pick an organization and workspace in the top bar.',
      'Start in Mission Desk: compose an objective, or open Agents to register one.',
    ],
  },
  {
    glyph: 'agents/planning',
    title: 'Missions',
    items: [
      'A mission spec pins the objective, outputs, constraints, sources, budget, risk profile and approval requirements.',
      'Planning reports seven named stages; the desk never shows fabricated percentages.',
      'High-risk missions cannot start directly in authorized mode.',
    ],
  },
  {
    glyph: 'workflow/branch',
    title: 'Workflows',
    items: [
      'Nodes are typed (agent, tool, gate, transform…); edges are typed (data, control, approval, error, memory).',
      'Incompatible connections are refused with a reason — read the validation panel.',
      'Publishing a version freezes its content hash; runs reference a version, never "latest".',
    ],
  },
  {
    glyph: 'governance/policy',
    title: 'Governance',
    items: [
      'Guard shows the active policy: permission matrix, budgets and approval config.',
      'Approvals bind to an operation fingerprint — the approver confirms exactly what will run.',
      'Emergency stop halts execution organization-wide until an owner releases it.',
    ],
  },
  {
    glyph: 'workflow/retry',
    title: 'Runs, traces, replays',
    items: [
      'Runs stream sequenced events; the detail view shows agent runs, tool runs and costs.',
      'Traces lay events on swim lanes per node; payloads are redacted references.',
      'Replays scrub history and can branch from a retryable checkpoint.',
    ],
  },
  {
    glyph: 'navigation/arena',
    title: 'Evaluations',
    items: [
      'Suites hold cases with adversarial scenarios (injection, tool failure, timeouts…).',
      'Arena runs compare candidates and produce a score matrix with evidence.',
      'Export results for your own records.',
    ],
  },
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 md:px-6">
      <p className="type-micro-label uppercase text-text-tertiary">Public</p>
      <h1 className="mb-8 font-display type-display-l text-text-primary">Documentation</h1>
      <div className="grid gap-5 md:grid-cols-2">
        {SECTIONS.map((section) => (
          <section key={section.title} className="rounded-lg border border-border bg-surface p-5">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised text-accent">
                <Glyph name={section.glyph} size={17} />
              </span>
              <h2 className="type-heading-3 text-text-primary">{section.title}</h2>
            </div>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5">
              {section.items.map((item) => (
                <li key={item} className="type-body-small text-text-secondary">
                  {item}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
