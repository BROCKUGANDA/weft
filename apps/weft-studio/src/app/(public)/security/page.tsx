import { Glyph } from '@/components/glyph/Glyph';

export const metadata = { title: 'Security' };

const PILLARS = [
  {
    glyph: 'governance/permission',
    title: 'Execution levels',
    body: 'Every operation is classified by its actual effect — observe, prepare, review, execute. Grants carry a ceiling and an expiry; agents inherit policy limits.',
  },
  {
    glyph: 'governance/approval',
    title: 'Fingerprint-bound approvals',
    body: 'A consequential operation requires a human decision bound to the exact operation fingerprint. Any change to the arguments invalidates the approval.',
  },
  {
    glyph: 'governance/safety_boundary',
    title: 'Policy engine as the only path',
    body: 'Tool calls traverse policy rules (resource patterns, allowed actions, rate limits). There is no bypass route — not for agents, not for convenience.',
  },
  {
    glyph: 'governance/revocation',
    title: 'Emergency stop',
    body: 'Owners can halt all execution with a deliberate typed confirmation. Release is a separate, audited action.',
  },
  {
    glyph: 'governance/lock',
    title: 'Secrets never reach the client',
    body: 'Connector credentials live in the secret manager. The console only sees metadata — kind, scopes, fingerprint, rotation dates — never secret material.',
  },
  {
    glyph: 'governance/audit',
    title: 'Complete audit trail',
    body: 'Actor, action, target, outcome and correlation id for every consequential event, queryable and exportable by admins.',
  },
];

const CLIENT_COMMITMENTS = [
  'Access tokens stay in memory; refresh tokens live in sessionStorage and are wiped on sign-out.',
  'Redacted payload references are labeled as redacted everywhere they are shown.',
  'The console renders stage order during planning — never fabricated progress percentages.',
  'Errors surface their correlation id so support can join client reports to server audit entries.',
];

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 md:px-6">
      <p className="type-micro-label uppercase text-text-tertiary">Public</p>
      <h1 className="mb-8 font-display type-display-l text-text-primary">Security model</h1>
      <div className="mb-10 grid gap-4 sm:grid-cols-2">
        {PILLARS.map((pillar) => (
          <section key={pillar.title} className="rounded-lg border border-border bg-surface p-5">
            <div className="mb-2 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised text-accent">
                <Glyph name={pillar.glyph} size={17} />
              </span>
              <h2 className="type-heading-3 text-text-primary">{pillar.title}</h2>
            </div>
            <p className="type-body-small text-text-secondary">{pillar.body}</p>
          </section>
        ))}
      </div>
      <section className="rounded-lg border border-border bg-surface p-5">
        <h2 className="mb-3 type-heading-2 text-text-primary">In this console</h2>
        <ul className="flex flex-col gap-2">
          {CLIENT_COMMITMENTS.map((item) => (
            <li key={item} className="flex items-start gap-2 type-body-small text-text-secondary">
              <Glyph name="governance/lock" size={13} className="mt-0.5 shrink-0 text-success" />
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
