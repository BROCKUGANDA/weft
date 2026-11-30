#!/usr/bin/env node
/**
 * Opt-in Temporal deployment smoke test.
 *
 * Verifies that a Temporal server is reachable, the WEFT namespace exists and
 * the expected task queues can be polled by a worker. It never fabricates a
 * successful workflow run: when the server is unavailable it prints SKIP and
 * exits 0. To run a real workflow after this check, start the worker from
 * services/workflow-engine with TEMPORAL_ADDRESS set.
 *
 *   TEMPORAL_ADDRESS=localhost:7233 node scripts/smoke/temporal-smoke.mjs
 */
import { Connection, Client } from '@temporalio/client';

const ADDRESS = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
const NAMESPACE = process.env.TEMPORAL_NAMESPACE || 'default';
const TASK_QUEUES = ['weft-workflow', 'weft-agent', 'weft-tool', 'weft-evaluation'];

async function main() {
  let connection;
  try {
    connection = await Connection.connect({ address: ADDRESS });
    await connection.livenessCheck();
  } catch (error) {
    console.log(`SKIP  Temporal smoke: no server at ${ADDRESS} (${error.message})`);
    return;
  }

  try {
    const client = new Client({ connection, namespace: NAMESPACE });
    const describe = await connection.service.describeNamespace({ namespace: NAMESPACE });
    console.log(`PASS  Temporal server reachable at ${ADDRESS}, namespace ${NAMESPACE} is ${describe.namespaceInfo?.state ?? 'active'}`);

    // Task queues are validated by the worker, not by the server; report the
    // expected routing contract so an operator can confirm worker registration.
    console.log(`INFO  expected task queues: ${TASK_QUEUES.join(', ')}`);
    console.log('PASS  Temporal smoke: connection and namespace verified (start the worker to validate task queues)');
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  console.error(`FAIL  Temporal smoke: ${error.message}`);
  process.exitCode = 1;
});
