/**
 * Runtime resolve hook for local development and tests.
 *
 * `packages/shared-types/package.json` currently publishes an `exports` map that
 * mixes subpath keys ("./ids") with a wildcard key ("*"), which Node rejects at
 * resolution time, and its sources import each other with ".js" specifiers that
 * do not exist on disk (they are ".ts" files). Until the owning workstream fixes
 * the package manifest, this hook maps the canonical package specifiers to their
 * real TypeScript sources and falls back ".js" -> ".ts" for those sources.
 *
 * It is registered by the service test script only; production builds compile
 * with tsc/bundlers and never load this hook.
 */
import { register } from 'node:module';

register('./resolver.mjs', import.meta.url);
