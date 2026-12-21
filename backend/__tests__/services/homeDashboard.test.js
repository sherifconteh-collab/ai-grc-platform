'use strict';

// Personal home scorecards: catalog permission checks, layout validation,
// optimistic save, filter parsing and the module adapters.

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/services/auditService', () => ({ logFromRequest: jest.fn().mockResolvedValue() }));
jest.mock('../../src/routes/dashboard', () => ({ queryDashboardStats: jest.fn() }));
jest.mock('../../src/routes/myWork', () => ({ loadMyWork: jest.fn() }));
jest.mock('../../src/routes/controlHealth', () => ({
  fetchControlRows: jest.fn(),
  scoreControl: jest.fn(),
  CONTROL_HEALTH_MAX_ROWS: 5000
}));

const pool = require('../../src/config/database');
const auditService = require('../../src/services/auditService');
const { queryDashboardStats } = require('../../src/routes/dashboard');
const { loadMyWork } = require('../../src/routes/myWork');
const home = require('../../src/services/homeDashboard');
const { CATALOG, defaultLayout, parseLayout } = require('../../src/services/homeDashboardCatalog');
const { parseFilters, dateCondition } = require('../../src/services/homeDashboardFilters');
const { moduleMetric } = require('../../src/services/homeDashboardModules');

const ORG = '0000000a-0000-4000-8000-00000000000a';
const USER = 'aaaaaaaa-0000-4000-8000-000000000001';
const user = { id: USER, organization_id: ORG, permissions: ['dashboard.read', 'controls.read', 'risks.read'] };
const kpi = (metric) => ({ id: metric, metric, visualization: 'kpi', width: 'normal', threshold: null });

beforeEach(() => {
  jest.clearAllMocks();
  pool.query.mockResolvedValue({ rows: [] });
});

describe('catalog', () => {
  it('lists only the metrics the user holds the permission for', async () => {
    const ids = (await home.catalog(user)).map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining(['compliance', 'risks', 'poam', 'control_health', 'assigned_work']));
    expect(ids).not.toContain('vulnerabilities');
    expect(ids).not.toContain('cmdb');
    expect(ids).not.toContain('audit_readiness');
  });

  it('carries no paid-module metrics', () => {
    expect(CATALOG.map((row) => row.id).sort()).toEqual(
      ['assigned_work', 'audit_readiness', 'cmdb', 'compliance', 'control_health', 'poam', 'risks', 'vulnerabilities']
    );
  });

  it('defaults to the first three available metrics', () => {
    expect(defaultLayout(CATALOG).widgets.map((w) => w.metric)).toEqual(['compliance', 'risks', 'poam']);
  });

  it('refuses a metric outside the user permissions', async () => {
    await expect(home.metric(user, 'cmdb')).rejects.toMatchObject({ status: 403 });
    await expect(home.metric(user, 'unknown')).rejects.toMatchObject({ status: 403 });
  });
});

describe('layout validation', () => {
  it('accepts a bounded version 1 layout', () => {
    expect(parseLayout({ schema_version: 1, widgets: [kpi('risks')] }).widgets).toHaveLength(1);
  });

  it.each([
    ['an unknown metric', { schema_version: 1, widgets: [kpi('unknown_metric')] }],
    ['duplicate widget ids', { schema_version: 1, widgets: [kpi('risks'), kpi('risks')] }],
    ['more than 12 widgets', { schema_version: 1, widgets: Array.from({ length: 13 }, (_, i) => ({ ...kpi('risks'), id: `w${i}` })) }],
    ['another schema version', { schema_version: 2, widgets: [] }],
    ['an unsupported filter', { schema_version: 1, widgets: [{ ...kpi('compliance'), filters: { from: '2026-01-01', to: '2026-02-01' } }] }]
  ])('rejects %s with 400', (_label, layout) => {
    expect(() => parseLayout(layout)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('metrics', () => {
  it('computes control coverage from the shared dashboard stats', async () => {
    queryDashboardStats.mockResolvedValue({ overall: { implemented: 6, satisfiedViaCrosswalk: 2, totalApplicable: 10, compliancePercentage: 80 } });
    const result = await home.metric(user, 'compliance');
    expect(queryDashboardStats).toHaveBeenCalledWith(ORG);
    expect(result).toMatchObject({ value: 80, numerator: 8, denominator: 10, unit: 'percent' });
  });

  it('counts open risks for the caller organization only, within the chosen dates', async () => {
    pool.query.mockResolvedValue({ rows: [{ numerator: 3, denominator: 5 }] });
    const result = await home.metric(user, 'risks', { from: '2026-01-01', to: '2026-03-31' });
    expect(result).toMatchObject({ value: 3, numerator: 3, denominator: 5, unit: 'count' });
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/FROM risks WHERE organization_id=\$1/);
    expect(params).toEqual([ORG, '2026-01-01', '2026-03-31']);
  });

  it('summarizes assigned work from the shared My Work loader', async () => {
    loadMyWork.mockResolvedValue({ summary: { total: 4, overdue: 1, due_this_week: 2, approvals: 1 }, coverage: { per_source_limit: 50, possibly_truncated: false } });
    const result = await moduleMetric(user, 'assigned_work', {}, {});
    expect(loadMyWork).toHaveBeenCalledWith(user);
    expect(result).toMatchObject({ value: 4, unit: 'count' });
    expect(result.breakdown.map((b) => b.value)).toEqual([1, 2, 1]);
  });

  it('asks for an engagement before querying audit readiness', async () => {
    const result = await moduleMetric(user, 'audit_readiness', {}, {});
    expect(result).toMatchObject({ value: null, unavailable_reason: expect.stringMatching(/engagement/) });
    expect(pool.query).not.toHaveBeenCalled();
  });
});

describe('filters', () => {
  it('rejects a filter the metric does not support, and unpaired or long date ranges', () => {
    expect(() => parseFilters('risks', { environment_id: '11111111-1111-4111-8111-111111111111' })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parseFilters('risks', { from: '2026-01-01' })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parseFilters('risks', { from: '2025-01-01', to: '2026-06-01' })).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('binds dates as parameters, never as SQL text', () => {
    const params = ['org'];
    const sql = dateCondition({ from: '2026-01-01', to: '2026-01-31' }, 'created_at', params);
    expect(sql).toBe("created_at >= $2::date AND created_at < ($3::date + interval '1 day')");
    expect(params).toEqual(['org', '2026-01-01', '2026-01-31']);
    expect(dateCondition({}, 'created_at', [])).toBe('true');
  });
});

describe('save', () => {
  function fakeClient(currentLayout) {
    const client = {
      query: jest.fn(async (sql) => {
        if (/FROM dashboard_views/.test(sql)) return { rows: currentLayout ? [{ id: 'view-1', layout: currentLayout }] : [] };
        if (/INSERT INTO dashboard_views/.test(sql)) return { rows: [{ id: 'view-new' }] };
        return { rows: [] };
      }),
      release: jest.fn()
    };
    pool.connect.mockResolvedValue(client);
    return client;
  }

  it('creates the personal layout at revision 1 and audits after commit', async () => {
    const client = fakeClient(null);
    const result = await home.save({ user, body: { expected_revision: 0, layout: { schema_version: 1, widgets: [kpi('risks')] } } });
    expect(result.revision).toBe(1);
    const sqls = client.query.mock.calls.map(([q]) => String(q).trim());
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls).toContain('COMMIT');
    const insert = client.query.mock.calls.find(([q]) => /INSERT INTO dashboard_views/.test(q));
    expect(insert[1][0]).toBe(ORG);
    expect(insert[1][1]).toBe(USER);
    expect(JSON.parse(insert[1][2])).toMatchObject({ kind: 'personal-home', revision: 1 });
    expect(auditService.logFromRequest).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ eventType: 'dashboard.home_layout_saved', resourceId: 'view-new' }));
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('answers 409 when the layout changed in another tab, and writes nothing', async () => {
    const client = fakeClient({ schema_version: 1, widgets: [], kind: 'personal-home', revision: 3 });
    await expect(home.save({ user, body: { expected_revision: 2, layout: { schema_version: 1, widgets: [] } } }))
      .rejects.toMatchObject({ status: 409 });
    const sqls = client.query.mock.calls.map(([q]) => String(q).trim());
    expect(sqls).toContain('ROLLBACK');
    expect(sqls.some((q) => /^(INSERT|UPDATE)/.test(q))).toBe(false);
    expect(auditService.logFromRequest).not.toHaveBeenCalled();
  });

  it('refuses a widget the user cannot see with 403 before opening a transaction', async () => {
    await expect(home.save({ user, body: { expected_revision: 0, layout: { schema_version: 1, widgets: [kpi('cmdb')] } } }))
      .rejects.toMatchObject({ status: 403 });
    expect(pool.connect).not.toHaveBeenCalled();
  });
});
