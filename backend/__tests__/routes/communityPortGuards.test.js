'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => next(),
  requirePermission: () => (req, res, next) => next(),
  requireTier: () => (req, res, next) => next(),
  isPlatformOwner: () => false
}));
jest.mock('../../src/middleware/edition', () => ({ requireProEdition: () => (req, res, next) => next() }));
jest.mock('../../src/middleware/rateLimit', () => ({
  createRateLimiter: () => (req, res, next) => next(),
  createOrgRateLimiter: () => (req, res, next) => next()
}));
jest.mock('../../src/services/auditService', () => ({ logFromRequest: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../src/services/webhookService', () => ({ enqueueWebhookEvent: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../src/services/realtimeEventService', () => ({
  notificationNew: jest.fn(),
  notificationRead: jest.fn(),
  notificationReadAll: jest.fn()
}));

const pool = require('../../src/config/database');
const exceptionsRouter = require('../../src/routes/exceptions');
const notificationsRouter = require('../../src/routes/notifications');
const risksRouter = require('../../src/routes/risks');
const sbomRouter = require('../../src/routes/sbom');
const { invokeRoute, makeReq, makeRes } = require('./_testUtils');

const ORG = 'org-1';
const REQUESTER = 'user-requester';
const APPROVER = 'user-approver';
const EXC_ID = '11111111-1111-4111-8111-111111111111';
const RISK_ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /exceptions/:id/approve separation of duties', () => {
  const approve = async (user, status = 'pending') => {
    pool.query.mockImplementation(async (sql) => {
      const q = String(sql);
      if (/^\s*SELECT id, status, created_by/.test(q)) return { rows: [{ id: EXC_ID, status, created_by: REQUESTER }] };
      if (/^\s*UPDATE control_exceptions/.test(q)) return { rows: [{ id: EXC_ID, status: 'active' }] };
      return { rows: [] };
    });
    const res = makeRes();
    await invokeRoute(exceptionsRouter, 'post', '/:id/approve', makeReq({ user, params: { id: EXC_ID } }), res);
    return res;
  };
  const updates = () => pool.query.mock.calls.filter(([sql]) => /^\s*UPDATE control_exceptions/.test(String(sql)));

  it('refuses the requester approving their own exception', async () => {
    const res = await approve({ id: REQUESTER, organization_id: ORG, permissions: ['controls.write'] });
    expect(res.statusCode).toBe(403);
    expect(updates()).toHaveLength(0);
  });

  it('refuses an exception that is not pending', async () => {
    const res = await approve({ id: APPROVER, organization_id: ORG, permissions: ['controls.write'] }, 'active');
    expect(res.statusCode).toBe(409);
    expect(updates()).toHaveLength(0);
  });

  it('lets a different user approve', async () => {
    const res = await approve({ id: APPROVER, organization_id: ORG, permissions: ['controls.write'] });
    expect(res.statusCode).toBe(200);
    expect(updates()).toHaveLength(1);
  });

  it('lets an administrator override and records the override', async () => {
    const auditService = require('../../src/services/auditService');
    const res = await approve({ id: REQUESTER, organization_id: ORG, permissions: ['*'] });
    expect(res.statusCode).toBe(200);
    expect(auditService.logFromRequest.mock.calls[0][1].details.sod_override).toBe(true);
  });
});

describe('PATCH /exceptions/:id status transitions', () => {
  it('refuses moving an exception into active or revoked through PATCH', async () => {
    pool.query.mockResolvedValue({ rows: [{ id: EXC_ID, status: 'pending' }] });
    for (const status of ['active', 'revoked']) {
      const res = makeRes();
      // eslint-disable-next-line no-await-in-loop
      await invokeRoute(exceptionsRouter, 'patch', '/:id', makeReq({
        user: { id: APPROVER, organization_id: ORG, permissions: ['controls.write'] },
        params: { id: EXC_ID },
        body: { status }
      }), res);
      expect(res.statusCode).toBe(400);
    }
  });
});

describe('POST /notifications org-wide broadcast', () => {
  const send = async (permissions, body) => {
    pool.query.mockResolvedValue({ rows: [{ id: 'n1' }] });
    const res = makeRes();
    await invokeRoute(notificationsRouter, 'post', '/', makeReq({
      user: { id: 'u1', organization_id: ORG, role: 'user', permissions },
      body: { type: 'system', title: 'Hello', message: 'World', ...body }
    }), res);
    return res;
  };

  it('refuses a non-admin broadcasting to the whole organization', async () => {
    const res = await send(['notifications.write'], {});
    expect(res.statusCode).toBe(403);
    expect(pool.query.mock.calls.filter(([sql]) => /INSERT INTO notifications/.test(String(sql)))).toHaveLength(0);
  });

  it('lets an administrator broadcast', async () => {
    const res = await send(['*'], {});
    expect(res.statusCode).toBe(201);
  });
});

describe('PUT /risks/:id accepted status', () => {
  const put = async (currentStatus, body) => {
    pool.query.mockImplementation(async (sql) => {
      const q = String(sql);
      if (/^\s*SELECT status FROM risks/.test(q)) return { rows: currentStatus ? [{ status: currentStatus }] : [] };
      if (/^\s*UPDATE risks/.test(q)) return { rows: [{ id: RISK_ID, status: body.status || currentStatus }] };
      return { rows: [] };
    });
    const res = makeRes();
    await invokeRoute(risksRouter, 'put', '/:id', makeReq({
      user: { id: 'u1', organization_id: ORG, permissions: ['risks.write'] },
      params: { id: RISK_ID },
      body
    }), res);
    return res;
  };

  it('refuses moving a risk into accepted through PUT', async () => {
    const res = await put('assessed', { status: 'accepted' });
    expect(res.statusCode).toBe(400);
  });

  it('allows editing an already accepted risk that resends status accepted', async () => {
    const res = await put('accepted', { title: 'Renamed risk', status: 'accepted' });
    expect(res.statusCode).toBe(200);
  });
});

describe('GET /sbom/:id/export filename', () => {
  it('keeps only header-safe characters in the download name', async () => {
    pool.query.mockResolvedValue({
      rows: [{ sbom_format: 'CycloneDX', spec_version: '1.5', file_name: 'my "sbom"\r\nX-Evil: 1é.json', sbom_data: { bomFormat: 'CycloneDX' } }]
    });
    const res = makeRes();
    await invokeRoute(sbomRouter, 'get', '/:id/export', makeReq({
      user: { id: 'u1', organization_id: ORG, permissions: ['assets.read'] },
      params: { id: 'sbom-1' }
    }), res);
    expect(res.statusCode).toBe(200);
    const disposition = res._headers['Content-Disposition'];
    expect(disposition).toMatch(/^attachment; filename="[A-Za-z0-9._-]+-cyclonedx\.json"$/);
  });

  it('refuses a non-CycloneDX SBOM', async () => {
    pool.query.mockResolvedValue({ rows: [{ sbom_format: 'SPDX', file_name: 'a.json', sbom_data: {} }] });
    const res = makeRes();
    await invokeRoute(sbomRouter, 'get', '/:id/export', makeReq({
      user: { id: 'u1', organization_id: ORG, permissions: ['assets.read'] },
      params: { id: 'sbom-1' }
    }), res);
    expect(res.statusCode).toBe(409);
  });
});
