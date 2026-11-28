import assert from 'node:assert/strict';
import { test } from 'node:test';
import { API_GROUPS, ENDPOINTS, endpointKey, endpointsForGroup, WS_PATH } from '../src/index.ts';

test('endpoint keys are unique across the whole contract', () => {
  const keys = ENDPOINTS.map(endpointKey);
  const unique = new Set(keys);
  assert.equal(unique.size, keys.length, 'duplicate method+path pairs exist in the contract');
});

test('every endpoint path starts with a slash and uses {param} placeholders', () => {
  for (const endpoint of ENDPOINTS) {
    assert.ok(endpoint.path.startsWith('/'), `bad path: ${endpoint.path}`);
    assert.match(endpoint.path, /^[a-z0-9\-{}/\.\w]+$/, `unexpected characters in ${endpoint.path}`);
  }
});

test('every endpoint group is one of the declared groups', () => {
  const groups = new Set(API_GROUPS);
  for (const endpoint of ENDPOINTS) {
    assert.ok(groups.has(endpoint.group as (typeof API_GROUPS)[number]), `unknown group ${endpoint.group}`);
  }
});

test('every declared group has at least one endpoint', () => {
  for (const group of API_GROUPS) {
    assert.ok(endpointsForGroup(group).length > 0, `group ${group} has no endpoints`);
  }
});

test('required roles use the declared vocabulary', () => {
  const roles = new Set(['owner', 'admin', 'operator', 'reviewer', 'viewer', 'any']);
  for (const endpoint of ENDPOINTS) {
    assert.ok(roles.has(endpoint.requiredRole), `unknown role ${endpoint.requiredRole} on ${endpoint.path}`);
  }
});

test('destructive endpoints require elevated roles', () => {
  for (const endpoint of ENDPOINTS) {
    if (endpoint.method === 'delete') {
      assert.ok(
        ['owner', 'admin', 'operator'].includes(endpoint.requiredRole),
        `delete on ${endpoint.path} is granted to ${endpoint.requiredRole}`,
      );
    }
  }
});

test('the websocket stream path is defined', () => {
  assert.equal(WS_PATH, '/api/v1/stream');
});
