'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => next(),
  requirePermission: (name) => {
    const middleware = (req, res, next) => next();
    middleware.permission = name;
    return middleware;
  }
}));
jest.mock('../../src/services/jobService', () => ({ enqueueJob: jest.fn().mockResolvedValue({}) }));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn() }));
// The recipient policy hashes candidate emails for the email_hash lookup;
// pin the hash so the mocked pool rows can match it deterministically.
jest.mock('../../src/utils/encrypt', () => ({ hashForLookup: (value) => `hash:${String(value).toLowerCase()}` }));
jest.mock('../../src/utils/schema', () => ({ hasPublicColumn: jest.fn() }));

const pool = require('../../src/config/database');
const { hasPublicColumn } = require('../../src/utils/schema');
const router = require('../../src/routes/scheduledReports');
const { invokeRoute, makeReq, makeRes } = require('./_testUtils');

const permissionOf = (method, path) => {
  const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
  return layer.route.stack.map((s) => s.handle.permission).find(Boolean);
};

const user = (permissions) => ({ id: 'u1', organization_id: 'org-1', permissions });
const body = (extra = {}) => ({ name: 'Weekly', report_type: 'compliance_summary', schedule: 'weekly', recipients: ['a@example.com'], ...extra });
const inserts = () => pool.query.mock.calls.filter(([sql]) => /INSERT INTO scheduled_reports/.test(sql));
const updates = () => pool.query.mock.calls.filter(([sql]) => /^\s*UPDATE scheduled_reports/.test(sql));

let allowListRows;
let orgUserRows;
let hashUserRows;
let legacyUserRows;
let existingReportType;

describe('scheduled report permissions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    allowListRows = [];
    orgUserRows = [{ email: 'a@example.com' }];
    hashUserRows = [{ email_hash: 'hash:a@example.com' }];
    legacyUserRows = [];
    existingReportType = 'audit_trail';
    hasPublicColumn.mockResolvedValue(false);
    pool.query.mockImplementation(async (sql) => {
      if (/organization_settings/.test(sql)) return { rows: allowListRows };
      if (/email_hash IS NULL/.test(sql)) return { rows: legacyUserRows };
      if (/email_hash = ANY/.test(sql)) return { rows: hashUserRows };
      if (/FROM users/.test(sql)) return { rows: orgUserRows };
      if (/SELECT report_type FROM scheduled_reports/.test(sql)) return { rows: [{ id: 'sr-1', report_type: existingReportType }] };
      if (/INSERT INTO scheduled_reports/.test(sql) || /UPDATE scheduled_reports/.test(sql)) return { rows: [{ id: 'sr-1', report_type: 'audit_trail' }] };
      return { rows: [] };
    });
  });

  it('keeps listing on reports.read but moves every write and run to settings.manage', () => {
    expect(permissionOf('get', '/')).toBe('reports.read');
    expect(permissionOf('post', '/')).toBe('settings.manage');
    expect(permissionOf('put', '/:id')).toBe('settings.manage');
    expect(permissionOf('patch', '/:id')).toBe('settings.manage');
    expect(permissionOf('delete', '/:id')).toBe('settings.manage');
    expect(permissionOf('post', '/:id/run')).toBe('settings.manage');
  });

  it('refuses an audit_trail schedule without audit.read and stores nothing', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ report_type: 'audit_trail' }) }), res);
    expect(res.statusCode).toBe(403);
    expect(inserts()).toHaveLength(0);
  });

  it('allows an audit_trail schedule with audit.read', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage', 'audit.read']), body: body({ report_type: 'audit_trail' }) }), res);
    expect(res.statusCode).toBe(201);
    expect(inserts()).toHaveLength(1);
  });

  it('allows an ordinary report type without audit.read', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body() }), res);
    expect(res.statusCode).toBe(201);
  });

  it('refuses editing an existing audit_trail schedule without audit.read', async () => {
    const res = makeRes();
    await invokeRoute(router, 'put', '/:id', makeReq({
      user: user(['settings.manage']), params: { id: 'sr-1' }, body: { recipients: ['x@example.net'] }
    }), res);
    expect(res.statusCode).toBe(403);
    expect(updates()).toHaveLength(0);
  });

  it('rejects an external recipient when the allow-list is empty and stores nothing', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: ['outsider@external.example'] }) }), res);
    expect(res.statusCode).toBe(400);
    expect(res._json.error).toMatch(/outsider@external\.example/);
    expect(inserts()).toHaveLength(0);
  });

  it('allows an external recipient whose domain is allow-listed', async () => {
    allowListRows = [{ setting_value: JSON.stringify(['external.example']) }];
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: ['outsider@external.example'] }) }), res);
    expect(res.statusCode).toBe(201);
    expect(inserts()).toHaveLength(1);
  });

  it('rejects a malformed recipient and stores nothing', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: ['not-an-email'] }) }), res);
    expect(res.statusCode).toBe(400);
    expect(inserts()).toHaveLength(0);
  });

  it('rejects a non-array recipients value', async () => {
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: 'a@example.com' }) }), res);
    expect(res.statusCode).toBe(400);
    expect(inserts()).toHaveLength(0);
  });

  it('accepts an org user when emails are stored hashed', async () => {
    hasPublicColumn.mockResolvedValue(true);
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: ['a@example.com'] }) }), res);
    expect(res.statusCode).toBe(201);
    expect(inserts()).toHaveLength(1);
  });

  it('rejects an external recipient in hashed-email mode when the domain is not allow-listed', async () => {
    hasPublicColumn.mockResolvedValue(true);
    hashUserRows = [];
    const res = makeRes();
    await invokeRoute(router, 'post', '/', makeReq({ user: user(['settings.manage']), body: body({ recipients: ['outsider@external.example'] }) }), res);
    expect(res.statusCode).toBe(400);
    expect(inserts()).toHaveLength(0);
  });

  it('refuses updating recipients to an external address when the allow-list is empty', async () => {
    const res = makeRes();
    await invokeRoute(router, 'put', '/:id', makeReq({
      user: user(['settings.manage', 'audit.read']), params: { id: 'sr-1' }, body: { recipients: ['x@external.example'] }
    }), res);
    expect(res.statusCode).toBe(400);
    expect(res._json.error).toMatch(/x@external\.example/);
    expect(updates()).toHaveLength(0);
  });

  it('allows updating recipients to an allow-listed external address', async () => {
    allowListRows = [{ setting_value: JSON.stringify(['external.example']) }];
    const res = makeRes();
    await invokeRoute(router, 'put', '/:id', makeReq({
      user: user(['settings.manage', 'audit.read']), params: { id: 'sr-1' }, body: { recipients: ['x@external.example'] }
    }), res);
    expect(res.statusCode).toBe(200);
    expect(updates()).toHaveLength(1);
  });
});
