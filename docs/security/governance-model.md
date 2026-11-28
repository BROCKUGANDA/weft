# WEFT Governance Model

## Execution levels

Ordered least to most capable:

| Level | Meaning | Default |
| --- | --- | --- |
| `observe` | Read-only analysis | Yes |
| `prepare` | Draft outputs/actions without external side effects | Consequential tools |
| `review` | Generate an approval request | High risk |
| `execute` | Perform explicitly permitted operations after authorization | Opt-in only |

`executionLevelAllows(granted, requested)` compares ranks. A tool's classification is
based on its **actual effect**, not its name. The built-in policy denies `shell*`,
`*sql*` and secret-protected tools.

## Approval binding

An approval record stores:

- exact tool/operation id,
- exact arguments,
- a deterministic operation fingerprint,
- expiry,
- required roles and number of approvers,
- policy version.

An agent can never approve its own action (`agent_self_authorization: false`). If any
input changes, the fingerprint changes and the approval is invalid. The connector
runtime rechecks the fingerprint immediately before executing. PostgreSQL enforces
fingerprint immutability with a trigger.

## Safe execution modes

| Mode | Behaviour |
| --- | --- |
| `simulation` | Controlled fixtures and isolated resources; no external side effects |
| `prepared` | Drafts only |
| `authorized` | Only policy-permitted and, where required, human-approved operations |

High-risk missions cannot start directly in `authorized` mode
(`missionSpecSchema.superRefine`). The competition demonstration uses simulation.

## Emergency stop

Activation rejects all new execution requests and requests cancellation of active
ones. It is owner-gated and audited. The UI never reports cancellation as successful
until the workflow engine confirms it; a distinct confirmation surface shows the
exact scope and consequences. Recovery requires an explicit, audited release.

## Audit

Every consequential action appends an immutable `audit_events` row with actor, action,
target, outcome, correlation id and redacted metadata. Traces and exports are filtered
by the requester's access scope. Retention is configurable per organization through
organization settings and policy.

## Verification status

Policy checks, approval fingerprint invalidation and emergency stop activation are
covered by offline tests. Production security requires the PostgreSQL driver, real
OIDC configuration and a security review before deployment.
