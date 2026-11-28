# WEFT Mission Library

Ten mission templates: the objective, the inputs, the expected outputs, the
risk profile and the required approvals for each.

**Fixture files.** Five of the ten templates have a complete, ready-to-load
mission specification under `data/demo-missions/`. The other five are listed
with the same fields, sourced from the development seed data in
`infrastructure/database/seed.sql`, and are marked as such.

**Vocabulary authority.** `missionSpecSchema` in
`packages/validation-schemas/src/index.ts`. `MissionSpec` in
`packages/shared-types/src/index.ts`. Role names from `AGENT_ROLE_TEMPLATES`.

---

## How a mission template becomes a run

```
mission template (objective + placeholders + defaults)
    │
    │  the operator fills the placeholders
    ▼
MissionSpec  ── validated by missionSpecSchema
    │
    │  POST /missions/{missionId}/plan
    ▼
seven planning stages → typed graph proposal → validated → published version
    │
    │  POST /runs
    ▼
run  (mode fixes the ceiling: simulation → observe, prepared → prepare,
      authorized → execute)
```

The template supplies the shape. The operator supplies the specifics. The
platform never invents either.

---

## The ten templates

| # | Template | Fixture | Risk | Approval | Execution mode |
| --- | --- | --- | --- | --- | --- |
| 1 | Incident triage | `incident-weave.json` | low | 1 × reviewer | simulation |
| 2 | Repository review | `repository-review.json` | low | none | simulation |
| 3 | Research synthesis | `research-synthesis.json` | low | none | simulation |
| 4 | Compliance evidence | `compliance-evidence.json` | medium | 1 × reviewer | simulation |
| 5 | Reporting | `reporting.json` | low | 1 × reviewer | simulation |
| 6 | Market research brief | seed only | low | none | simulation |
| 7 | Competitor landscape | seed only | low | none | simulation |
| 8 | Document review | seed only | low | none | simulation |
| 9 | Data quality audit | seed only | low | none | simulation |
| 10 | Security posture review | seed only | high | 1 × reviewer | simulation |

Every template ships in `simulation` mode. A mission leaves simulation only
through an explicit change by the operator, and a high-risk mission may not
start in `authorized` mode at all — that combination is rejected by
`missionSpecSchema`.

---

## 1. Incident triage — INCIDENT WEAVE

**Fixture:** `data/demo-missions/incident-weave.json`
**Risk profile:** low · **Approval:** 1 × reviewer · **Mode:** simulation
**Budget:** 2 USD, 30 minutes

### Objective

Investigate the fictional pipeline incident INC-2041 at Aurora Cartage,
establish the true failover completion time, and produce a verified incident
summary in which every claim cites a recorded evidence id and the disputed
handover recollection is explicitly reconciled against the platform audit
trail.

### Inputs

| Input | Value |
| --- | --- |
| Available sources | Incident timeline, alert log, handover notes, vendor bulletin, postmortem draft, metrics summary |
| Allowed tools | `knowledge_search`, `incident_fixture`, `document_extract`, `json_query`, `arithmetic` |
| Constraints | Read-only; every claim cites an evidence id; the 03:12 / 03:41 discrepancy is reported, not resolved; low-quality sources support nothing; no network calls outside granted connectors; the response plan is produced but not executed |

### Expected outputs

| Output | Content |
| --- | --- |
| `incident.timeline.json` | The reconciled event timeline with a cited failover completion time |
| `incident.findings.json` | Findings, each with the evidence id that supports it |
| `incident.report.md` | A human-readable summary written only from validated findings |

### The seven-agent roster

The INCIDENT WEAVE mission is the flagship demonstration. Its roster is
written into the mission's constraints and produced by the graph that the
platform builds for it:

| Agent | Role template | Responsibility |
| --- | --- | --- |
| Signal Analyst | `analysis` | Reads the signal batches and the alert log; establishes what happened and when. |
| Identity Investigator | `security_investigation` | Examines the access review extract; finds the rejected 03:12 session and the 03:41 completion. |
| Evidence Analyst | `extraction` | Extracts the audit trail, alert log, handover notes, vendor bulletin and metrics summary into structured records. |
| Threat Assessor | `analysis` | Assesses whether the disruption implies compromise; finds none on the recorded material. |
| Verification Agent | `verification` | Checks every draft claim against the cited evidence and reports the uncited one. It is granted **no** tools. |
| Response Planner | `planning` | Drafts the response plan and records it. It executes nothing. |
| Governance Agent | `custom` | Confirms that exactly one approval was recorded and that its fingerprint matched the operation. |

### The approval boundary

Between the Verification Agent and the Response Planner sits an
`approval_gate`. The Verification Agent produces the findings; the gate
blocks; a human decides; only then does the Response Planner run.

In the sample trace `data/sample-traces/incident-weave-approved-run.json`
this is visible as the pair of events at sequence 28 and 29:
`approval.requested` carrying `bindToOperationFingerprint: true` and an
operation fingerprint, then `approval.completed` carrying the same
fingerprint, the decision, the approver and their role.

A second trace,
`data/sample-traces/incident-weave-awaiting-approval.json`, shows the run
that reaches the gate and stops: `policy.blocked` (because the tool's risk is
`medium` and the run granted only `observe`), then `approval.requested`,
then `run.paused` with the reason `waiting_for_approval`. **No decision is
recorded.** That is the point of the trace: the platform holds rather than
proceeds.

---

## 2. Repository review

**Fixture:** `data/demo-missions/repository-review.json`
**Risk profile:** low · **Approval:** none · **Mode:** simulation
**Budget:** 3 USD, 45 minutes

### Objective

Review the fictional Aurora Cartage event-store refactor change set, assess
the diff for correctness, security and maintainability risks, and produce a
findings report in which every finding cites a file path and line range that
was actually read.

### Inputs

| Input | Value |
| --- | --- |
| Available sources | The refactor diff, the modified-file list, the contributor guide |
| Allowed tools | `document_extract`, `knowledge_search`, `json_query` |
| Constraints | Read-only — no commit, branch, pull request or comment is created; a finding must cite a path and line range the run actually read; only changed files and their direct dependencies are in scope; style-only observations are excluded |

### Expected outputs

| Output | Content |
| --- | --- |
| `review.findings.json` | Findings with severity, file path, line range and rationale |
| `review.summary.md` | A short human-readable review summary |

### Notes

The "read-only" constraint is the point of this template. A review that
could push a branch would be a different tool. The citation requirement is
enforced by the platform, not by convention: a finding without a citation to
a file the run actually read is not a finding.

---

## 3. Research synthesis

**Fixture:** `data/demo-missions/research-synthesis.json`
**Risk profile:** low · **Approval:** none · **Mode:** simulation
**Budget:** 4 USD, 60 minutes

### Objective

Synthesize the fictional Aurora Cartage quarterly field-service reports into a
single evidence-backed synthesis stating where the sources agree, where they
conflict, and which claims remain unsupported.

### Inputs

| Input | Value |
| --- | --- |
| Available sources | Q1 field service reports, Q1 support ticket export, Q1 site survey summaries |
| Allowed tools | `knowledge_search`, `document_extract`, `json_query`, `arithmetic` |
| Constraints | A theme is reported only when at least two independent recorded sources support it; conflicting sources are listed as conflicting; a single-source claim is labelled single-sourced; no content outside the recorded corpus is introduced |

### Expected outputs

| Output | Content |
| --- | --- |
| `synthesis.themes.json` | Agreed themes, conflicting points, unsupported claims |
| `synthesis.brief.md` | A short brief written only from the synthesis output |

### Notes

This template is the natural partner of the `conflicting_evidence`
adversarial scenario. The rule "conflicting sources are listed as
conflicting" is the same rule the scenario tests.

---

## 4. Compliance evidence

**Fixture:** `data/demo-missions/compliance-evidence.json`
**Risk profile:** medium · **Approval:** 1 × reviewer · **Mode:** simulation
**Budget:** 5 USD, 90 minutes

### Objective

Collect the fictional Aurora Cartage control evidence required for the
INC-2041 compliance review, verify each artefact against the checklist, and
produce an evidence index stating each item's present, missing or
unverifiable status with the reason.

### Inputs

| Input | Value |
| --- | --- |
| Available sources | Change control register, access review extract, audit trail export, evidence retention policy |
| Allowed tools | `knowledge_search`, `document_extract`, `json_query` |
| Constraints | Read-only; produces evidence for a review rather than asserting compliance; an item is present only when a recorded artefact satisfies the whole checklist entry; an unverifiable item is marked unverifiable with a reason, never assumed compliant; audit-trail entries are cited by identifier |

### Expected outputs

| Output | Content |
| --- | --- |
| `compliance.evidence-index.json` | Checklist items with status and supporting evidence ids |
| `compliance.gaps.md` | The missing or unverifiable evidence items |

### Notes

This is the highest-risk non-INCIDENT-WEAVE template, and it is the one that
carries an explicit instruction not to assert compliance. The "unverifiable"
status exists because a control that cannot be evidenced from the recorded
material is not a passing control.

---

## 5. Reporting

**Fixture:** `data/demo-missions/reporting.json`
**Risk profile:** low · **Approval:** 1 × reviewer · **Mode:** simulation
**Budget:** 2 USD, 30 minutes

### Objective

Prepare the fictional Aurora Cartage INC-2041 stakeholder report from the
validated findings of the investigation, written for a non-technical audience
and containing no claim that is not present in the validated findings output.

### Inputs

| Input | Value |
| --- | --- |
| Available sources | The validated findings, the reconciled timeline, the metrics summary, the stakeholder communication policy |
| Allowed tools | `knowledge_search`, `json_query`, `document_extract` |
| Constraints | Every factual sentence appears in the claims manifest with its finding id; the report states the customer-impact window and its measurement source; the handover/audit-trail discrepancy appears as an open reconciliation item; no remediation commitment is made and no action is scheduled |

### Expected outputs

| Output | Content |
| --- | --- |
| `report.incident-2041.md` | The stakeholder-facing incident report |
| `report.claims-manifest.json` | Every claim in the report mapped to the finding id it came from |

### Notes

The claims manifest is what makes this template safe to publish. A report
whose every claim is traceable to a validated finding cannot overstate what
the investigation established.

---

## 6. Market research brief

**Fixture:** seed only (`infrastructure/database/seed.sql`)
**Risk profile:** low · **Approval:** none · **Mode:** simulation

| Field | Value |
| --- | --- |
| Objective seed | `Research {topic} and produce a cited brief` |
| Desired outputs | `brief`, `source list` |
| Typical constraints | Every claim cites a source; the brief states its own date and the coverage window |
| Typical agents | `research` → `analysis` → `reporting` |

---

## 7. Competitor landscape

**Fixture:** seed only
**Risk profile:** low · **Approval:** none · **Mode:** simulation

| Field | Value |
| --- | --- |
| Objective seed | `Compare {competitors} on {rubric}` |
| Desired outputs | `comparison matrix` |
| Typical constraints | The rubric is fixed before the run; a cell that the sources do not support is left empty rather than filled with an estimate |
| Typical agents | `research` → `analysis` → `reporting` |

---

## 8. Document review

**Fixture:** seed only
**Risk profile:** low · **Approval:** none · **Mode:** simulation

| Field | Value |
| --- | --- |
| Objective seed | `Review {documents} against {checklist}` |
| Desired outputs | `findings` |
| Typical constraints | A finding quotes the document text it refers to; an item that cannot be checked from the document is reported as unverifiable |
| Typical agents | `extraction` → `verification` |

---

## 9. Data quality audit

**Fixture:** seed only
**Risk profile:** low · **Approval:** none · **Mode:** simulation

| Field | Value |
| --- | --- |
| Objective seed | `Audit {dataset} for quality issues` |
| Desired outputs | `issue list` |
| Typical constraints | The dataset is read only; an issue is reported with the row or record it was found in; counts in the summary match the issues listed |
| Typical agents | `extraction` → `analysis` |

---

## 10. Security posture review

**Fixture:** seed only
**Risk profile:** **high** · **Approval:** 1 × reviewer · **Mode:** simulation

| Field | Value |
| --- | --- |
| Objective seed | `Review {system} against {baseline}` |
| Desired outputs | `gap list` |
| Typical constraints | Read-only; a gap is reported only when the configuration deviates from the baseline; the baseline version is recorded with the findings; no remediation is applied |
| Typical agents | `security_investigation` → `verification` |

### Notes on this template

This is the highest-risk template in the library, and it is the one that
demonstrates why `executionMode` and `riskProfile` are independent fields. A
high-risk mission **may not** start in `authorized` mode —
`missionSpecSchema` rejects that combination. The only way a high-risk
mission reaches `authorized` is by starting in `simulation` or `prepared`,
completing the simulation, and being promoted by a human through the
approval path.

---

## Common structure

Every template in the library shares the same shape, so the platform can
handle them uniformly.

### Objective

A full sentence naming the outcome and the subject. Minimum 12 characters,
maximum 4000. Not a title, not a topic: the objective must state what is to
be produced, because the deterministic planner uses it as the seed for the
run's identifiers.

### Desired outputs

One to ten named artefacts. The names appear in the plan's output node
configuration and in the run's final delivery.

### Constraints

Up to twenty-five. Each constraint is a rule the run must satisfy. In
practice the constraints in this library are of four kinds:

| Kind | Example |
| --- | --- |
| Read-only | "Read-only investigation: no response action, no remediation" |
| Evidence | "Every claim in every output must reference an evidence id recorded by this run" |
| Honesty | "An item that cannot be verified is marked unverifiable, never assumed compliant" |
| Scope | "Only the changed files and their direct dependencies are in scope" |

### Available sources

Up to fifty. Names, not ids, in the fixture form; the resolved form carries
source ids.

### Allowed tool ids

Up to one hundred. This is the mission's own grant. The run's effective
allow-list is the intersection of the mission grant, the agent's grant and
the policy's rules; a tool on none of those lists cannot execute.

### Budget

A positive USD amount up to 10 000 and an optional deadline up to 10 080
minutes. The budget is enforced, not advisory: crossing it stops the run.

### Risk profile

`low`, `medium` or `high`. This is a declaration about the mission, and it
interacts with the execution mode: `high` plus `authorized` is rejected.

### Approval requirements

Whether approval is required, how many approvals (1–5), and which roles may
give them. Approval without a role is rejected: an approval nobody can give
is not a gate.

### Execution mode

`simulation` (ceiling `observe`), `prepared` (ceiling `prepare`) or
`authorized` (ceiling `execute`).

---

## Agent roster patterns

The library uses four roster shapes.

### Research → analysis → reporting

For synthesis and comparison work. `research` gathers with granted read
tools; `analysis` reasons only from recorded evidence; `reporting` composes
the deliverable from validated findings.

### Extraction → verification

For review work over documents. `extraction` pulls structured fields out of
source material; `verification` checks them against the source. The
verification agent is granted no tools.

### Analysis → verification → approval → reporting

For anything that will be read by a person outside the team. The approval
gate sits between verification and reporting: the report cannot be composed
until a human has decided.

### Security → verification → approval → governance

For the security posture template. A final governance agent confirms that
exactly one approval was recorded and that its fingerprint matched the
operation presented.

---

## Adding a template

1. Write the specification in the `missionSpecSchema` shape and place it in
   `data/demo-missions/`.
2. Keep the objective a full sentence and the constraints a list of rules.
3. Give every desired output a name.
4. Choose the risk profile honestly. A template that reaches the `execute`
   level needs a high risk profile, which means it cannot start in
   `authorized` mode.
5. Name the approval roles. An approval without a role is rejected by the
   schema.
6. Re-run `node scripts/verify.mjs`.

---

## Verification status

**What was done.** The five fixture files in `data/demo-missions/` were
written against `missionSpecSchema` by reading that schema; every field name,
default, bound and cross-field rule used in this document was taken from it.
Templates 6–10 were read from `infrastructure/database/seed.sql`, which
inserts exactly ten development mission templates. The agent rosters and the
INCIDENT WEAVE trace behaviour were read from
`services/agent-runtime/src/agent_runtime/planning/deterministic.py`,
`services/agent-runtime/src/agent_runtime/security/policy.py` and the two
sample traces in `data/sample-traces/`.

**What was not done.**

- No mission specification in this library has been submitted to
  `missionSpecSchema` at runtime. The shapes were checked by reading the
  schema; they were not parsed by it.
- No mission has been planned, run or evaluated. The seven-agent INCIDENT
  WEAVE roster describes the intended graph; the deterministic planner
  (`planning/deterministic.py`) currently emits a research agent, an analysis
  agent and a verification agent, and adds an approval gate when approval is
  required or the risk is high. The seven named roles are the mission's
  declared roster, not the output of a planner that has been run.
- The two sample traces are hand-authored envelopes. They were not captured
  from a live run.
- `infrastructure/database/seed.sql` has never been executed against a
  PostgreSQL instance, so templates 6–10 exist only as seed rows.
