#!/usr/bin/env bash
# Deploy WEFT on the shared Hetzner host (hetzner-hermes, Coolify).
#
# Run ON the host from a repo clone (~/weft):
#   bash scripts/deploy-vps.sh --init-env   # first time: generate secrets
#   bash scripts/deploy-vps.sh              # subsequent deploys
#
# Public edge is the host's Coolify Traefik (labels in compose.prod.yml);
# DNS: weft.aiazimara.com + api.aiazimara.com -> this host (Cloudflare
# proxied). Auth is dark until a real OIDC issuer is configured in
# infrastructure/docker/.env (see compose.prod.yml header).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ENV_FILE="infrastructure/docker/.env"
COMPOSE="docker compose -f infrastructure/docker/docker-compose.yml -f infrastructure/docker/compose.prod.yml"
SERVICES="postgres redis core-api agent-runtime realtime-gateway weft-studio"

rand() { openssl rand -hex "$1" 2>/dev/null || head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [[ "${1:-}" == "--init-env" ]]; then
  if [[ -f "$ENV_FILE" ]]; then
    echo "$ENV_FILE already exists — refusing to overwrite."
    exit 1
  fi
  umask 077
  {
    echo "# WEFT production secrets — generated on host, never commit."
    echo "POSTGRES_PASSWORD=$(rand 24)"
    echo "WEFT_JWT_SECRET=$(rand 32)"
    echo "WEFT_BUNDLE_SECRET=$(rand 32)"
    echo "WEFT_SERVICE_TOKEN=$(rand 32)"
    echo "# OIDC (set real values to enable sign-in):"
    echo "# WEFT_OIDC_ISSUER=https://auth.aiazimara.com"
    echo "# WEFT_OIDC_CLIENT_ID=weft"
    echo "# WEFT_OIDC_CLIENT_SECRET="
  } > "$ENV_FILE"
  echo "Wrote $ENV_FILE (chmod 600 via umask)."
  exit 0
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE — run with --init-env first." >&2
  exit 1
fi

echo "==> Pulling latest"
git pull --ff-only

echo "==> Building images"
# shellcheck disable=SC2086
$COMPOSE build $SERVICES

echo "==> Starting data services"
$COMPOSE up -d postgres redis

echo "==> Waiting for Postgres"
for _ in $(seq 1 30); do
  if $COMPOSE exec -T postgres pg_isready -U weft -d weft >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "==> Applying migrations"
$COMPOSE exec -T core-api node services/core-api/scripts/migrate.mjs || {
  # core-api container may not be created yet on first deploy; start it
  # (it will fail health until migrations exist, which is fine here).
  $COMPOSE up -d core-api >/dev/null 2>&1 || true
  sleep 3
  $COMPOSE exec -T core-api node services/core-api/scripts/migrate.mjs
}

echo "==> Starting application services"
# shellcheck disable=SC2086
$COMPOSE up -d $SERVICES

echo "==> Loopback health checks"
curl -fsS http://127.0.0.1:4100/api/v1/platform/health >/dev/null && echo "core-api  OK"
curl -fsS http://127.0.0.1:3102/ >/dev/null && echo "studio    OK"

$COMPOSE ps
echo "Deployed. Public: https://weft.aiazimara.com (sign-in disabled until OIDC is configured)"
