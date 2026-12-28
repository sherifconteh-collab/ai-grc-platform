'use strict';

// POST /controls/:id/inherit: a real run applies every update in one transaction;
// a dry run never opens one.

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => next(),
  requirePermission: () => (req, res, next) => next()
}));
jest.mock('../../src/middleware/rateLimit', () => ({ createRateLimiter: () => (req, res, next) => next() }));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn() }));
jest.mock('../../src/services/auditService', () => ({ logFromRequest: jest.fn().mockResolvedValue() }));
jest.mock('../../src/services/dynamicConfigService', () => ({ getConfigValue: jest.fn().mockResolvedValue({ value: 90 }) }));
jest.mock('../../src/services/crosswalkCreditService', () => ({}));
jest.mock('../../src/services/webhookService', () => ({ enqueueWebhookEvent: jest.fn().mockResolvedValue() }));
jest.mock('../../src/services/poamGateService', () => ({}));

const pool = require('../../src/config/database');
const router = require('../../src/routes/controls');
const { invokeRoute, makeReq, makeRes } = require('./_testUtils');

const SOURCE = '11111111-1111-4111-8111-111111111111';
const TARGETS = ['22222222-2222-4222-8222-222222222221', '22222222-2222-4222-8222-222222222222'];

function makeFakes({ failOn } = {}) {
  const client = {
    query: jest.fn(async (sql) => {
      const q = String(sql);
      if (failOn && failOn.test(q)) throw new Error('boom');
      if (/SELECT status/.test(q)) return { rows: [{ status: 'not_started' }] };
      return { rows: [], rowCount: 0 };
    }),
    release: jest.fn()
  };
  pool.connect.mockResolvedValue(client);
  pool.query.mockImplementation(async (sql) => {
    const q = String(sql);
    if (/FROM control_mappings/.test(q)) {
      return { rows: TARGETS.map((id) => ({ target_control_id: id, similarity_score: 95, mapping_type: 'equivalent', target_control_code: 'X', target_control_title: 'T' })) };
    }
    if (/SELECT status/.test(q)) return { rows: [{ status: 'in_progress' }] };
    return { rows: [], rowCount: 0 };
  });
  return client;
}

async function inherit(body) {
  const req = makeReq({ user: { id: 'u1', organization_id: 'org-1' }, params: { id: SOURCE }, body });
  const res = makeRes();
  await invokeRoute(router, 'post', '/:id/inherit', req, res);
  return res;
}

describe('POST /controls/:id/inherit transaction', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs every write between BEGIN and COMMIT on one client and releases it', async () => {
    const client = makeFakes();
    const res = await inherit({});
    expect(res.statusCode).toBe(200);
    const sqls = client.query.mock.calls.map(([q]) => String(q).trim());
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls[sqls.length - 1]).toBe('COMMIT');
    expect(sqls.filter((q) => /^INSERT INTO control_implementations/.test(q))).toHaveLength(2);
    expect(sqls.filter((q) => /^INSERT INTO control_inheritance_events/.test(q))).toHaveLength(2);
    expect(pool.query.mock.calls.some(([q]) => /INSERT INTO control_/.test(q))).toBe(false);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back, releases, and answers a generic 500 when a write fails', async () => {
    const client = makeFakes({ failOn: /^\s*INSERT INTO control_inheritance_events/ });
    const res = await inherit({});
    expect(res.statusCode).toBe(500);
    expect(res._json).toEqual({ success: false, error: 'Failed to run control inheritance' });
    const sqls = client.query.mock.calls.map(([q]) => String(q).trim());
    expect(sqls).toContain('ROLLBACK');
    expect(sqls).not.toContain('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('does not open a transaction for a dry run and writes nothing', async () => {
    const client = makeFakes();
    const res = await inherit({ dryRun: true });
    expect(res.statusCode).toBe(200);
    expect(pool.connect).not.toHaveBeenCalled();
    expect(client.query).not.toHaveBeenCalled();
    expect(pool.query.mock.calls.some(([q]) => /^\s*INSERT/.test(q))).toBe(false);
  });
});
