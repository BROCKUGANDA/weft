import { Glyph } from '@/components/glyph/Glyph';

export const metadata = { title: 'Architecture' };

const LAYERS = [
  {
    glyph: 'navigation/foundry',
    title: 'WEFT Studio (this console)',
    body: 'Next.js App Router client. Talks to the REST contract only — every endpoint is resolved through @weft/api-contracts; no private endpoints, no side channels.',
  },
  {
    glyph: 'systems/api',
    title: 'Core API (NestJS)',
    body: 'The gateway: auth, tenancy, mission/agent/workflow registries, policy engine and the approval workflow. Emits the canonical success/failure envelopes.',
  },
  {
    glyph: 'workflow/sequence',
    title: 'Workflow engine',
    body: 'Executes typed graphs node by node. Every state change is an immutable, sequenced event envelope delivered over the realtime gateway.',
  },
  {
    glyph: 'agents/monitoring',
    title: 'Agent runtime (Python)',
    body: 'Runs agent turns against model providers, tools and context sources. Mirrors the shared vocabulary package-by-package.',
  },
  {
    glyph: 'systems/connector',
    title: 'Connector runtime',
    body: 'Holds credentials in the secret manager, enforces rate limits and reports connector state transitions.',
  },
  {
    glyph: 'navigation/arena',
    title: 'Evaluation service',
    body: 'Runs candidate comparison suites, including adversarial scenarios, and produces the score matrices the Arena renders.',
  },
];

const CLIENT_PRINCIPLES = [
  { glyph: 'systems/memory', title: 'Tokens as single source', body: 'Colors, type, space, radius and motion come from packages/design-tokens via a generated CSS file. Components never hardcode hex values.' },
  { glyph: 'agents/research', title: 'Original glyph family', body: 'Icons are the WEFT glyph set (32-unit viewBox, 1.75 stroke) inlined at build time — no third-party icon libraries.' },
  { glyph: 'governance/lock', title: 'Contract-first data', body: 'Pages render what the API returned. When the backend is unreachable, the console says so — it never invents rows.' },
  { glyph: 'governance/audit', title: 'Correlation everywhere', body: 'Each request carries a correlation id; error envelopes echo it, and the UI surfaces it for support joins.' },
];

export default function ArchitecturePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 md:px-6">
      <p className="type-micro-label uppercase text-text-tertiary">Public</p>
      <h1 className="mb-8 font-display type-display-l text-text-primary">Architecture</h1>
      <ol className="mb-12 flex flex-col gap-4">
        {LAYERS.map((layer, index) => (
          <li key={layer.title} className="flex gap-4 rounded-lg border border-border bg-surface p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-accent">
              <Glyph name={layer.glyph} size={19} />
            </span>
            <div>
              <h2 className="type-heading-3 text-text-primary">
                <span className="font-mono type-body-small text-text-tertiary">{index + 1}. </span>
                {layer.title}
              </h2>
              <p className="type-body-small text-text-secondary">{layer.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <h2 className="mb-5 type-heading-1 text-text-primary">How this console is built</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {CLIENT_PRINCIPLES.map((p) => (
          <section key={p.title} className="rounded-lg border border-border bg-surface p-5">
            <div className="mb-2 flex items-center gap-2">
              <Glyph name={p.glyph} size={16} className="text-accent" />
              <h3 className="type-heading-3 text-text-primary">{p.title}</h3>
            </div>
            <p className="type-body-small text-text-secondary">{p.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
