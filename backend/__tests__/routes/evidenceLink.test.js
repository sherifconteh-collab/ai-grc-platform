'use strict';

// POST /evidence/:id/link writes every requested link in one statement, scoped
// to the caller's organization, so a failure cannot leave a partial link set.

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => next(),
  requirePermission: () => (req, res, next) => next(),
  requireTier: () => (req, res, next) => next()
}));
jest.mock('../../src/middleware/rateLimit', () => ({
  createRateLimiter: () => (req, res, next) => next()
}));
jest.mock('../../src/services/auditService', () => ({
  logFromRequest: jest.fn().mockResolvedValue()
}));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn(), serializeError: (e) => String(e) }));
jest.mock('../../src/services/realtimeEventService', () => ({ evidenceUploaded: jest.fn() }));
jest.mock('../../src/services/orgRagService', () => ({}));
jest.mock('../../src/services/evidenceVersionService', () => ({}));

const pool = require('../../src/config/database');
const router = require('../../src/routes/evidence');
const { invokeRoute, makeReq, makeRes } = require('./_testUtils');

const EVIDENCE_ID = '11111111-1111-4111-8111-111111111111';
const CONTROLS = ['22222222-2222-4222-8222-222222222221', '22222222-2222-4222-8222-222222222222'];

function link(body) {
  const req = makeReq({ user: { id: 'user-1', organization_id: 'org-b' }, params: { id: EVIDENCE_ID }, body });
  const res = makeRes();
  return invokeRoute(router, 'post', '/:id/link', req, res).then(() => res);
}

describe('POST /evidence/:id/link', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockImplementation(async (sql) => {
      if (/FROM framework_controls/.test(sql)) return { rows: CONTROLS.map((id) => ({ id })) };
      if (/SELECT id FROM evidence/.test(sql)) return { rows: [{ id: EVIDENCE_ID }] };
      return { rows: [], rowCount: 2 };
    });
  });

  it('inserts all links in one organization-scoped statement', async () => {
    const res = await link({ controlIds: CONTROLS, notes: 'n' });
    expect(res.statusCode).toBe(200);
    const inserts = pool.query.mock.calls.filter(([sql]) => /INSERT INTO evidence_control_links/.test(sql));
    expect(inserts).toHaveLength(1);
    const [sql, values] = inserts[0];
    expect(sql).toMatch(/unnest\(\$2::uuid\[\]\)/);
    expect(sql).toMatch(/e\.organization_id = \$4/);
    expect(values).toEqual([EVIDENCE_ID, CONTROLS, 'n', 'org-b']);
  });

  it('refuses a control id that is not a UUID before writing anything', async () => {
    const res = await link({ controlIds: [CONTROLS[0], 'not-a-uuid'] });
    expect(res.statusCode).toBe(400);
    expect(pool.query.mock.calls.some(([sql]) => /INSERT INTO evidence_control_links/.test(sql))).toBe(false);
  });

  it('writes nothing and answers 404 when the evidence belongs to another organization', async () => {
    pool.query.mockImplementation(async (sql) => {
      if (/FROM framework_controls/.test(sql)) return { rows: CONTROLS.map((id) => ({ id })) };
      return { rows: [] };
    });
    const res = await link({ controlIds: CONTROLS });
    expect(res.statusCode).toBe(404);
    expect(pool.query.mock.calls.some(([sql]) => /INSERT INTO evidence_control_links/.test(sql))).toBe(false);
  });
});
