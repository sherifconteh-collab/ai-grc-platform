'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => { req.user = { id: 'u1', organization_id: 'org1' }; next(); },
  requirePermission: () => (req, res, next) => next()
}));
jest.mock('../../src/middleware/rateLimit', () => ({ createRateLimiter: () => (req, res, next) => next() }));
jest.mock('../../src/services/auditService', () => ({ logFromRequest: jest.fn().mockResolvedValue() }));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn() }));

const pool = require('../../src/config/database');
const router = require('../../src/routes/cmmc');
const { startApp } = require('./_httpHarness');

const PKG_ID = '11111111-1111-4111-8111-111111111111';

function makeClient(handlers) {
  const client = {
    query: jest.fn(async (sql, params) => {
      for (const [pattern, handler] of handlers) if (sql.includes(pattern)) return handler(sql, params);
      return { rows: [] };
    }),
    release: jest.fn()
  };
  pool.connect.mockResolvedValue(client);
  return client;
}

let app;
beforeAll(async () => { app = await startApp(router); });
afterAll(async () => { await app.close(); });
beforeEach(() => jest.clearAllMocks());

describe('POST /packages', () => {
  test('requires a name and a valid level', async () => {
    makeClient([]);
    expect((await app.call('POST', '/packages', { body: {} })).status).toBe(400);
    expect((await app.call('POST', '/packages', { body: { name: 'A', level: 'level_9' } })).status).toBe(400);
  });

  test('creates the package and its first history row in one transaction, scoped to the org', async () => {
    const client = makeClient([['INSERT INTO cmmc_packages', () => ({ rows: [{ id: PKG_ID, organization_id: 'org1', phase: 'prepare_scope' }] })]]);
    const response = await app.call('POST', '/packages', { body: { name: 'Enclave', level: 'level_2' } });
    expect(response.status).toBe(201);
    const sqls = client.query.mock.calls.map((c) => c[0]);
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls.some((s) => s.includes('INSERT INTO cmmc_phase_history'))).toBe(true);
    expect(sqls[sqls.length - 1]).toBe('COMMIT');
    expect(client.query.mock.calls[1][1][0]).toBe('org1');
  });

  test('releases the transaction connection before awaiting audit logging', async () => {
    const auditService = require('../../src/services/auditService');
    const client = makeClient([['INSERT INTO cmmc_packages', () => ({ rows: [{ id: PKG_ID, organization_id: 'org1', phase: 'prepare_scope' }] })]]);
    const order = [];
    client.release.mockImplementation(() => order.push('release'));
    auditService.logFromRequest.mockImplementationOnce(async () => { order.push('audit'); });
    const response = await app.call('POST', '/packages', { body: { name: 'Enclave', level: 'level_2' } });
    expect(response.status).toBe(201);
    expect(order).toEqual(['release', 'audit']);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  test('validates the linked system before checking out a transaction connection', async () => {
    const client = makeClient([['INSERT INTO cmmc_packages', () => ({ rows: [{ id: PKG_ID, organization_id: 'org1', phase: 'prepare_scope' }] })]]);
    const order = [];
    pool.query.mockImplementationOnce(async () => { order.push('system-lookup'); return { rows: [{ id: PKG_ID }] }; });
    pool.connect.mockImplementationOnce(async () => { order.push('connect'); return client; });
    const response = await app.call('POST', '/packages', { body: { name: 'Enclave', system_id: PKG_ID } });
    expect(response.status).toBe(201);
    expect(order).toEqual(['system-lookup', 'connect']);
  });

  test('returns 404 for a system outside the organization', async () => {
    makeClient([]);
    pool.query.mockResolvedValue({ rows: [] });
    const response = await app.call('POST', '/packages', { body: { name: 'A', system_id: PKG_ID } });
    expect(response.status).toBe(404);
  });
});

describe('POST /packages/:id/transition', () => {
  const pkg = (phase) => ({ id: PKG_ID, organization_id: 'org1', phase, status: 'not_started', current_scope_version_id: 'sv1' });

  test('a package id that is not a UUID is 404 without touching the database for it', async () => {
    makeClient([['FOR UPDATE', () => ({ rows: [] })]]);
    const response = await app.call('POST', '/packages/not-a-uuid/transition', { body: { to_phase: 'self_assess' } });
    expect(response.status).toBe(404);
  });

  test('refuses with 409 and the unmet conditions when the scope gate fails', async () => {
    const client = makeClient([
      ['FOR UPDATE', () => ({ rows: [pkg('prepare_scope')] })],
      ['FROM cmmc_scope_versions', () => ({ rows: [{ id: 'sv1', boundary_text: 'x' }] })],
      ['FROM cmmc_scope_assets', () => ({ rows: [{ n: 0 }] })]
    ]);
    const response = await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'self_assess' } });
    expect(response.status).toBe(409);
    expect(response.json.unmet).toEqual([expect.stringMatching(/in-scope asset/)]);
    expect(client.query.mock.calls.map((c) => c[0])).toContain('ROLLBACK');
  });

  test('advances when the gate passes and records history', async () => {
    const client = makeClient([
      ['FOR UPDATE', () => ({ rows: [pkg('prepare_scope')] })],
      ['FROM cmmc_scope_versions', () => ({ rows: [{ id: 'sv1', boundary_text: 'x' }] })],
      ['FROM cmmc_scope_assets', () => ({ rows: [{ n: 3 }] })],
      ['UPDATE cmmc_packages', () => ({ rows: [{ id: PKG_ID, phase: 'self_assess' }] })]
    ]);
    const response = await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'self_assess', notes: 'ready' } });
    expect(response.status).toBe(200);
    expect(client.query.mock.calls.some((c) => c[0].includes('INSERT INTO cmmc_phase_history'))).toBe(true);
  });

  test('cannot skip a phase and cannot pass a gate that does not exist yet', async () => {
    makeClient([['FOR UPDATE', () => ({ rows: [pkg('self_assess')] })]]);
    expect((await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'decision' } })).status).toBe(409);
    const blocked = await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'remediate' } });
    expect(blocked.status).toBe(409);
    expect(blocked.json.unmet[0]).toMatch(/catalog|objectives|determinations/i);
  });

  test('reverting from decision needs a note', async () => {
    makeClient([['FOR UPDATE', () => ({ rows: [pkg('decision')] })]]);
    const response = await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'assessor_review', action: 'revert' } });
    expect(response.status).toBe(409);
    expect(response.json.unmet).toEqual([expect.stringMatching(/requires a note/)]);
  });
});

describe('scope versions', () => {
  test('rejects a missing boundary and bad asset categories', async () => {
    makeClient([]);
    expect((await app.call('POST', `/packages/${PKG_ID}/scope-versions`, { body: {} })).status).toBe(400);
    const bad = await app.call('POST', `/packages/${PKG_ID}/scope-versions`, {
      body: { boundary_text: 'b', assets: [{ asset_name: 'x', category: 'weird' }] }
    });
    expect(bad.status).toBe(400);
  });

  test('creates the next version number and points the package at it', async () => {
    const client = makeClient([
      ['FOR UPDATE', () => ({ rows: [{ id: PKG_ID, organization_id: 'org1' }] })],
      ['MAX(version_number)', () => ({ rows: [{ n: 3 }] })],
      ['INSERT INTO cmmc_scope_versions', (sql, params) => ({ rows: [{ id: 'sv3', version_number: params[2] }] })]
    ]);
    const response = await app.call('POST', `/packages/${PKG_ID}/scope-versions`, {
      body: { boundary_text: 'The enclave', assets: [{ asset_name: 'FS01', category: 'cui_asset' }] }
    });
    expect(response.status).toBe(201);
    expect(response.json.data.version_number).toBe(3);
    const sqls = client.query.mock.calls.map((c) => c[0]);
    expect(sqls.some((s) => s.includes('INSERT INTO cmmc_scope_assets'))).toBe(true);
    expect(sqls.some((s) => s.includes('SET current_scope_version_id'))).toBe(true);
  });
});

describe('status cannot be set through a transition', () => {
  test.each(['final', 'conditional', 'in_progress'])('rejects status %s before touching the database', async (status) => {
    const client = makeClient([]);
    const response = await app.call('POST', `/packages/${PKG_ID}/transition`, { body: { to_phase: 'prepare_scope', action: 'note', status } });
    expect(response.status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });
});

describe('DELETE /packages/:id', () => {
  test('puts the phase in the DELETE predicate, so a concurrent advance is never erased', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ id: PKG_ID, name: 'x' }] });
    const response = await app.call('DELETE', `/packages/${PKG_ID}`);
    expect(response.status).toBe(200);
    expect(pool.query.mock.calls[0][0]).toMatch(/DELETE FROM cmmc_packages[\s\S]*phase = 'prepare_scope'/);
  });

  test('is 409 when the package exists but has left prepare_scope, 404 when it does not exist', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ id: PKG_ID, phase: 'remediate' }] });
    expect((await app.call('DELETE', `/packages/${PKG_ID}`)).status).toBe(409);
    pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    expect((await app.call('DELETE', `/packages/${PKG_ID}`)).status).toBe(404);
  });
});
