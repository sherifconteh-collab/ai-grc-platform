'use strict';

// Ported ControlWeaver-Pro fixes: sign-offs record the signed-in user only,
// PBC auto-create denies an empty framework scope, and finding links stay
// inside the engagement and its framework scope.

process.env.NODE_ENV = 'test';

const ORG = '0000000a-0000-4000-8000-00000000000a';
const ENG = '33333333-3333-4333-8333-333333333333';
const ME = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'aaaaaaaa-0000-4000-8000-000000000002';
const PBC = 'bbbbbbbb-0000-4000-8000-000000000001';
const PROC = 'cccccccc-0000-4000-8000-000000000001';
const CONTROL = 'dddddddd-0000-4000-8000-000000000001';
const mockUsers = { auditor: { id: ME, organization_id: ORG, permissions: ['assessments.read', 'assessments.write'] } };
const mockScope = { codes: ['nist_800_53'] };

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/middleware/auth', () => require('./_httpHarness').mockAuthModule(mockUsers));
jest.mock('../../src/utils/logger', () => ({ log: jest.fn(), serializeError: (e) => String(e) }));
jest.mock('../../src/services/auditService', () => ({ logFromRequest: jest.fn().mockResolvedValue(undefined), log: jest.fn() }));
jest.mock('../../src/services/llmService', () => ({}));
jest.mock('../../src/routes/assessments/_shared', () => ({
  ...jest.requireActual('../../src/routes/assessments/_shared'),
  assertEngagementAccess: jest.fn(async () => ({ id: ENG, status: 'fieldwork', framework_codes: [] })),
  ensureOrgUser: jest.fn(async () => true),
  logAuditEvent: jest.fn(async () => undefined),
  resolveEngagementFrameworkCodes: jest.fn(async () => mockScope.codes)
}));

const pool = require('../../src/config/database');
const router = require('../../src/routes/assessments');
const { startApp } = require('./_httpHarness');

const inserts = (table) => pool.query.mock.calls.filter(([sql]) => new RegExp(`INSERT INTO ${table}`).test(String(sql)));

let app;
beforeAll(async () => { app = await startApp(router, '/a'); });
afterAll(async () => { await app.close(); });
beforeEach(() => {
  jest.clearAllMocks();
  mockScope.codes = ['nist_800_53'];
  pool.query.mockImplementation(async (sql, params = []) => {
    const q = String(sql);
    if (/INSERT INTO audit_signoffs/.test(q)) return { rows: [{ id: 's-1', signoff_type: params[2], status: params[3], signed_by: params[5] }] };
    if (/FROM assessment_procedures ap/.test(q)) return { rows: [{ id: PROC, procedure_id: 'AC-1.1', framework_code: 'soc2' }] };
    if (/FROM audit_pbc_requests WHERE id/.test(q)) return { rows: [] };
    if (/INSERT INTO audit_findings/.test(q)) return { rows: [{ id: 'f-1' }] };
    return { rows: [] };
  });
});

describe('engagement sign-off actor', () => {
  const sign = (body) => app.call('POST', `/a/engagements/${ENG}/signoffs`, { as: 'auditor', body: { signoff_type: 'auditor', ...body } });

  test('refuses a signed_by that names someone else', async () => {
    const res = await sign({ signed_by: OTHER });
    expect(res.status).toBe(400);
    expect(inserts('audit_signoffs')).toHaveLength(0);
  });

  test('records the signed-in user when signed_by is omitted or names the caller', async () => {
    for (const body of [{}, { signed_by: ME }, { signed_by: null }]) {
      pool.query.mockClear();
      const res = await sign(body);
      expect(res.status).toBe(201);
      expect(inserts('audit_signoffs')[0][1][5]).toBe(ME);
    }
  });
});

describe('PBC auto-create scope', () => {
  test('an empty effective framework scope denies every procedure', async () => {
    mockScope.codes = [];
    const res = await app.call('POST', `/a/engagements/${ENG}/pbc/auto-create`, { as: 'auditor', body: { procedure_ids: [PROC] } });
    expect(res.status).toBe(400);
    expect(inserts('audit_pbc_requests')).toHaveLength(0);
  });
});

describe('finding references', () => {
  const create = (body) => app.call('POST', `/a/engagements/${ENG}/findings`, { as: 'auditor', body: { title: 'Gap', description: 'Observed gap', ...body } });

  test('refuses a PBC request outside this engagement', async () => {
    const res = await create({ related_pbc_request_id: PBC });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/PBC request in this engagement/);
    expect(inserts('audit_findings')).toHaveLength(0);
  });

  test('refuses a control when the engagement has no framework scope', async () => {
    mockScope.codes = [];
    const res = await create({ control_id: CONTROL });
    expect(res.status).toBe(400);
    expect(inserts('audit_findings')).toHaveLength(0);
  });

  test('refuses a reference that is not a UUID', async () => {
    const res = await create({ related_workpaper_id: 'not-a-uuid' });
    expect(res.status).toBe(400);
  });
});
