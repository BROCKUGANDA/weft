// Test-only environment: Jest runs with NODE_ENV=test, where the ephemeral
// JWT secret path applies. Dev auth stays opt-in in production code; the
// suite opts in explicitly here so the dev IdP is available offline.
process.env.WEFT_DEV_AUTH ??= 'true';
