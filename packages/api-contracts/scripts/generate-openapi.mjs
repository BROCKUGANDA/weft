#!/usr/bin/env node
/**
 * Generates packages/api-contracts/openapi.json from the endpoint table in
 * src/index.ts so the published contract can never drift from the source.
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS, API_BASE_PATH, WS_PATH } from '../src/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'openapi.json');

const errorSchema = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', example: 'WEFT-PERM-001' },
        message: { type: 'string' },
        severity: { type: 'string', enum: ['info', 'warning', 'error', 'critical'] },
        correlationId: { type: 'string' },
        occurredAt: { type: 'string', format: 'date-time' },
        retryable: { type: 'boolean' },
        recovery: { type: 'string' },
        details: { type: 'object', additionalProperties: true },
      },
      required: ['code', 'message', 'severity', 'correlationId', 'occurredAt', 'retryable'],
    },
  },
};

function pathTemplate(path) {
  return path.replace(/\{([^}]+)\}/g, '{$1}');
}

function parametersFor(path) {
  return [...path.matchAll(/\{([^}]+)\}/g)].map((match) => ({
    name: match[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
}

const paths = {};

for (const endpoint of ENDPOINTS) {
  const full = `${API_BASE_PATH}${endpoint.path}`;
  paths[full] ??= {};
  const params = parametersFor(endpoint.path);

  const responses = {
    200: {
      description: endpoint.summary,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              data: { description: endpoint.response, type: 'object' },
              correlationId: { type: 'string' },
            },
          },
        },
      },
    },
    400: { description: 'Invalid request', content: { 'application/json': { schema: errorSchema } } },
    401: { description: 'Authentication required', content: { 'application/json': { schema: errorSchema } } },
    403: { description: 'Permission denied', content: { 'application/json': { schema: errorSchema } } },
    404: { description: 'Not found', content: { 'application/json': { schema: errorSchema } } },
    409: { description: 'Synchronization conflict', content: { 'application/json': { schema: errorSchema } } },
    429: { description: 'Rate limited', content: { 'application/json': { schema: errorSchema } } },
  };

  if (endpoint.method === 'delete') {
    responses['204'] = { description: 'Deleted' };
  }

  paths[full][endpoint.method] = {
    operationId: `${endpoint.group}_${endpoint.path.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}_${endpoint.method}`,
    summary: endpoint.summary,
    tags: [endpoint.group],
    parameters: params,
    security: endpoint.requiredRole === 'any' ? [] : [{ bearerAuth: [] }],
    'x-required-role': endpoint.requiredRole,
    'x-idempotent': endpoint.idempotent === true,
    responses,
  };
}

const document = {
  openapi: '3.1.0',
  info: {
    title: 'WEFT Core API',
    version: '0.1.0',
    description:
      'WEFT Core API — the authoritative control plane for agent teams, workflow definitions, execution, governance and traces.',
  },
  servers: [{ url: '/', description: 'Current host' }],
  tags: [...new Set(ENDPOINTS.map((e) => e.group))].map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: { ErrorResponse: errorSchema },
  },
  'x-websocket': {
    path: WS_PATH,
    description: 'Versioned execution event stream. See @weft/event-protocol.',
  },
};

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
console.log(`OpenAPI written: ${Object.keys(paths).length} paths, ${ENDPOINTS.length} operations.`);
