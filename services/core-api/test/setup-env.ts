// Test-only environment: Jest runs with NODE_ENV=test, where the ephemeral
// JWT secret path applies. Dev auth stays opt-in in production code; the
// suite opts in explicitly here so the dev IdP is available offline.
// NODE_ENV is forced (not just defaulted) so a developer shell exporting
// NODE_ENV=development cannot leak into the suite and trip the fail-closed
// secret gate.
process.env.NODE_ENV = 'test';
process.env.WEFT_DEV_AUTH ??= 'true';
