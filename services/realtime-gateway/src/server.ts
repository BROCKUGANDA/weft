/**
 * Standalone realtime gateway server (`WEFT_GATEWAY_TOKEN_PRINCIPALS` auth).
 * The primary topology embeds the gateway in core-api (see
 * `services/core-api/src/modules/runs/runs.module.ts`); this entry point is
 * for operating the gateway as its own process. Without token principals
 * configured it still starts, but every connection is rejected fail-closed.
 */

import { createServer as createHttpServer, type Server } from 'node:http';
import { createEnvTokenAuthenticator } from './auth.js';
import { createGateway, type CreatedGateway } from './index.js';
import { InMemoryEventStore, PostgresEventStore } from './resume.js';

export interface StandaloneGateway {
  server: Server;
  gateway: CreatedGateway;
  listen(port?: number): Promise<void>;
  close(): Promise<void>;
}

export async function createStandaloneServer(): Promise<StandaloneGateway> {
  const principalsJson = process.env.WEFT_GATEWAY_TOKEN_PRINCIPALS;
  const authenticate = principalsJson ? createEnvTokenAuthenticator(principalsJson) : undefined;
  let eventStore: InMemoryEventStore | PostgresEventStore = new InMemoryEventStore();
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    eventStore = new PostgresEventStore(pool as never);
  }
  const gateway = createGateway({ eventStore, authenticate });
  const server = createHttpServer();
  await gateway.attach(server as never);
  return {
    server,
    gateway,
    listen: (port = Number(process.env.GATEWAY_PORT ?? 4001)) =>
      new Promise<void>((resolve) => {
        server.listen(port, () => resolve());
      }),
    close: () =>
      new Promise<void>((resolve) => {
        gateway.close();
        server.close(() => resolve());
      }),
  };
}

export async function startStandaloneGateway(): Promise<StandaloneGateway> {
  const standalone = await createStandaloneServer();
  const port = Number(process.env.GATEWAY_PORT ?? 4001);
  await standalone.listen(port);
  console.log(`[weft-gateway] standalone realtime gateway listening on :${port}`);
  return standalone;
}

// Entry guard without import.meta so CJS consumers (core-api jest) can import
// the package index without a SyntaxError.
const entry = process.argv[1];
if (entry && /(^|[\\/])server\.(ts|js|mjs|cjs)$/.test(entry)) {
  startStandaloneGateway().catch((error: unknown) => {
    console.error('[weft-gateway] failed to start', error);
    process.exit(1);
  });
}
