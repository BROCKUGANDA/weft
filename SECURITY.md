# Security Policy

## Reporting a vulnerability

Report suspected vulnerabilities privately to the repository maintainers. Do not open a public
issue for an unfixed vulnerability. Include the affected component, reproduction steps, impact
and any suggested remediation.

## Security posture of this repository

WEFT governs agentic systems, so its own security posture is part of the product:

- **Tenant isolation** is enforced at the API and database query layers (PostgreSQL row-level
  security on tenant-owned tables), not by hiding UI controls.
- **Secrets never reach the client.** OAuth tokens and API keys are written to a secret store
  on first use; APIs return credential *metadata* only (scopes, expiry, fingerprint).
- **Approvals bind to an operation fingerprint.** Changing an operation's inputs after approval
  invalidates that approval. An agent can never authorize its own consequential action.
- **Execution levels** (observe → prepare → review → execute) gate every tool call. The default
  posture is conservative; there is no unrestricted shell, arbitrary SQL or blanket secret access.
- **Audit trails are append-only** and cover every consequential action, with redaction of
  sensitive payload material.
- **Traces and exports are redacted** according to the requesting user's access policy.
- **Emergency stop** rejects new execution requests and requests cancellation of active ones;
  cancellation is only reported as successful once the execution system confirms it.

## Dependency policy

- Node dependencies are pinned through `package-lock.json`; Python dependencies through
  `pyproject.toml` lock-compatible constraints.
- CI runs `npm audit`, `pip-audit` and secret scanning (`gitleaks`) on every push.
- SBOM generation is part of the release pipeline.
- No dependency may be added that performs network calls with customer data unless it is
  explicitly reviewed and documented in `docs/security/`.

## Security documentation

- Threat model: [`docs/security/threat-model.md`](docs/security/threat-model.md)
- Governance model: [`docs/security/governance-model.md`](docs/security/governance-model.md)
- API authorization model: [`docs/api/api-reference.md`](docs/api/api-reference.md)
