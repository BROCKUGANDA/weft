import { Glyph } from '@/components/glyph/Glyph';

export const metadata = { title: 'Features' };

const GROUPS = [
  {
    title: 'Mission Desk',
    glyph: 'navigation/loom',
    points: [
      'Mission composition: objective, desired outputs, constraints, budget, risk profile, approval requirements.',
      'Seven-stage planning sequence rendered as named stages — interpreting, capabilities, tools, agent roles, dependencies, governance, validation.',
      'Templates seeded from past missions; execution modes: simulation, prepared, authorized.',
    ],
  },
  {
    title: 'Agent Registry',
    glyph: 'agents/research',
    points: [
      'Full configuration editor: model settings, tool allow-list, permission matrix, context policy, memory policy, token/timeout/retry limits, cost budget.',
      'Draft → validated → approved → published lifecycle with version history and config hashes.',
      'Reliability metrics per agent: success rate, retry rate, latency, token usage.',
    ],
  },
  {
    title: 'Workflow Editor',
    glyph: 'workflow/sequence',
    points: [
      'SVG graph canvas with pan/zoom, node drag, ports and typed edges (data, control, approval, error, memory).',
      'Connection validation refuses incompatible gestures with an explicit reason string.',
      'Minimap, validation panel, version compare, signed export/import.',
    ],
  },
  {
    title: 'Run Theatre & Trace Explorer',
    glyph: 'navigation/theatre',
    points: [
      'Live run detail with the sequenced event stream — every entry from a real envelope.',
      'Swim-lane timelines per node and agent run; payload inspector over redacted payload refs.',
      'Replay scrubber with retryable checkpoints and branch-from-checkpoint.',
    ],
  },
  {
    title: 'WEFT Guard',
    glyph: 'navigation/guard',
    points: [
      'Permission matrix over policy rules: resources, actions, execution level ceilings, rate limits.',
      'Budget governance: daily, monthly and per-run ceilings with warning thresholds.',
      'Emergency stop with a deliberate typed-confirmation surface; release is separate and audited.',
    ],
  },
  {
    title: 'Evaluation Arena',
    glyph: 'navigation/arena',
    points: [
      'Adversarial scenario suites: prompt injection, tool failure, provider timeout, conflicting evidence and more.',
      'Candidate comparison: score matrix per case, pass rates, latency, token and cost deltas.',
      'Evidence inspection shows citations and failure reasons behind each verdict.',
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 md:px-6">
      <p className="type-micro-label uppercase text-text-tertiary">Public</p>
      <h1 className="mb-8 font-display type-display-l text-text-primary">Feature tour</h1>
      <div className="grid gap-5 md:grid-cols-2">
        {GROUPS.map((group) => (
          <section key={group.title} className="rounded-lg border border-border bg-surface p-5">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-raised text-accent">
                <Glyph name={group.glyph} size={18} />
              </span>
              <h2 className="type-heading-3 text-text-primary">{group.title}</h2>
            </div>
            <ul className="flex flex-col gap-2">
              {group.points.map((point) => (
                <li key={point} className="flex items-start gap-2 type-body-small text-text-secondary">
                  <Glyph name="states/success" size={13} className="mt-0.5 shrink-0 text-success" />
                  {point}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
