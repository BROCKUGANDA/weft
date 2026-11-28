# WEFT developer entry points. Run from the repository root.
# On Windows use Git Bash, WSL, or a Make implementation that provides bash.

PROFILE ?= core
COMPOSE := docker compose -f infrastructure/docker/docker-compose.yml -f infrastructure/docker/docker-compose.override.yml
DATABASE_URL ?= postgresql://weft:weft_dev_password@localhost:5432/weft

.PHONY: install dev test typecheck lint migrate seed seed-sql compose-up compose-down logs openapi glyphs verify format

install:
	npm ci

dev:
	node scripts/dev-up.mjs $(PROFILE)

test:
	npm test

typecheck:
	npm run typecheck

lint:
	npm run lint

migrate:
	DATABASE_URL="$(DATABASE_URL)" bash infrastructure/database/migrate.sh

seed:
	node scripts/seed-dev.mjs

seed-sql:
	DATABASE_URL="$(DATABASE_URL)" psql -v ON_ERROR_STOP=1 -f infrastructure/database/seed.sql

compose-up:
	node scripts/dev-up.mjs $(PROFILE)

compose-down:
	node scripts/dev-down.mjs

logs:
	$(COMPOSE) logs -f

openapi:
	node packages/api-contracts/scripts/generate-openapi.mjs

glyphs:
	node packages/glyph-assets/scripts/generate-glyphs.mjs

verify:
	node scripts/verify.mjs

format:
	node scripts/format.mjs
