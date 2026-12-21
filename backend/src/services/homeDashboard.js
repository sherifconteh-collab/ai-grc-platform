// @tier: community
'use strict';
const pool = require('../config/database');
const { queryDashboardStats } = require('../routes/dashboard');
const auditService = require('./auditService');
const { CATALOG, can, defaultLayout, parseLayout } = require('./homeDashboardCatalog');
const { readDefaults } = require('./homeDashboardDefaults');
const { vulnerabilityMetric } = require('./homeDashboardVulnerabilities');
const { moduleMetric } = require('./homeDashboardModules');
const { assetMetric } = require('./homeDashboardAssets');
const { parseFilters, authorizeFilters, supportedFilters, dateCondition, scopeOptions, visibleWidgets } = require('./homeDashboardFilters');
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}
async function catalog(user) {
  const result = [];
  for (const metric of CATALOG) {
    if (!can(user, metric.permission)) continue;
    result.push({
      ...metric,
      definition_version: 1,
      unit: metric.unit || null,
      empty_behavior: metric.state === 'available' && metric.unit === 'count' ? 'zero' : 'unavailable',
      freshness: metric.state === 'available'
        ? 'Queried on refresh; source freshness is not verified. No shared widget cache'
        : 'Planned adapter; no source data is queried',
      filters: metric.state === 'available' ? ['current-state', ...supportedFilters(metric.id, user)] : [],
      visualizations: metric.state === 'available' ? [...metric.visualizations, 'table'] : [],
      comparison: 'No historical comparison available',
      errors: [
        { status: 400, condition: 'Invalid or unsupported query filters', recovery: 'Choose supported scope and paired recorded dates within 366 inclusive days, or clear filters.' },
        { status: 404, condition: 'Selected scope unavailable', recovery: 'Clear the scope or choose a currently authorized scope; missing scopes are never reported as zero.' },
        { status: 401, condition: 'Session unavailable', recovery: 'Sign in again.' },
        { status: 403, condition: 'Unknown, planned or unauthorized metric', recovery: 'Reload the catalog; access is rechecked on every request.' },
        { status: 429, condition: 'Request limit reached', recovery: 'Wait before retrying.' },
        { status: 503, condition: 'Authorization lookup unavailable', recovery: 'Retry after database/schema recovery; no fallback grant is substituted.' },
        { status: 500, condition: 'Source query failed', recovery: 'Refresh to retry; no zero or cached success is substituted.' },
      ],
    });
  }
  return result;
}
async function read(user) {
  const available = await catalog(user);
  const { rows } = await pool.query(
    "SELECT layout FROM dashboard_views WHERE organization_id=$1 AND user_id=$2 AND is_shared=false AND layout->>'kind'='personal-home' ORDER BY updated_at DESC,id LIMIT 1",
    [user.organization_id, user.id],
  );
  const saved = rows[0]?.layout;
  const allowed = new Set(available.filter((row) => row.state === 'available').map((row) => row.id));
  const layout = saved
    ? parseLayout({ schema_version: saved.schema_version, widgets: saved.widgets })
    : defaultLayout(available);
  // Keep inaccessible preferences on disk so a permission change cannot expose metrics or destroy a personal layout.
  const visible = await visibleWidgets(user, layout.widgets, allowed);
  return {
    layout: { ...layout, widgets: visible },
    revision: saved?.revision || 0,
    catalog: available,
    hidden_widgets: layout.widgets.length - visible.length,
    organization_default: await readDefaults(user, available),
    can_publish_defaults: can(user, 'settings.manage'),
  };
}
async function save(req) {
  const { z } = require('zod');
  const input = z
    .strictObject({ expected_revision: z.number().int().nonnegative(), layout: z.unknown() })
    .safeParse(req.body);
  if (!input.success) fail(400, 'Expected revision and a versioned layout are required');
  const layout = parseLayout(input.data.layout);
  const allowed = new Set(
    (await catalog(req.user)).filter((row) => row.state === 'available').map((row) => row.id),
  );
  if (layout.widgets.some((row) => !allowed.has(row.metric)))
    fail(403, 'A widget is unavailable or outside your permissions');
  for (const widget of layout.widgets) await authorizeFilters(req.user, widget.metric, widget.filters || {});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `home:${req.user.organization_id}:${req.user.id}`,
    ]);
    const {
      rows: [current],
    } = await client.query(
      "SELECT id,layout FROM dashboard_views WHERE organization_id=$1 AND user_id=$2 AND is_shared=false AND layout->>'kind'='personal-home' ORDER BY updated_at DESC,id LIMIT 1 FOR UPDATE",
      [req.user.organization_id, req.user.id],
    );
    if ((current?.layout.revision || 0) !== input.data.expected_revision)
      fail(409, 'Your layout changed in another tab; reload before saving');
    // The editing draft contains only authorized widgets. Preserve inaccessible
    // preferences under the same lock/CAS; omission cannot mean deletion for them.
    const previous = current?.layout.widgets || [];
    const visibleIds = new Set((await visibleWidgets(req.user, previous, allowed, client)).map(row => row.id));
    const retained = previous.filter(row => !visibleIds.has(row.id));
    const submittedIds = new Set(layout.widgets.map((row) => row.id));
    if (
      retained.some((row) => submittedIds.has(row.id)) ||
      retained.length + layout.widgets.length > 12
    )
      fail(409, 'Hidden widget preferences conflict with this layout; free a slot or reload');
    const persisted = parseLayout({
      ...layout,
      widgets: [...layout.widgets, ...retained],
    });
    const saved = {
      ...persisted,
      kind: 'personal-home',
      revision: input.data.expected_revision + 1,
    };
    let id = current?.id;
    if (id)
      await client.query(
        'UPDATE dashboard_views SET layout=$3::jsonb,updated_at=clock_timestamp() WHERE organization_id=$1 AND user_id=$2 AND id=$4',
        [req.user.organization_id, req.user.id, JSON.stringify(saved), id],
      );
    else {
      const result = await client.query(
        "INSERT INTO dashboard_views(organization_id,user_id,name,is_shared,layout,created_by) VALUES($1,$2,'Personal home',false,$3::jsonb,$2) RETURNING id",
        [req.user.organization_id, req.user.id, JSON.stringify(saved)],
      );
      id = result.rows[0].id;
    }
    await client.query('COMMIT');
    await auditService.logFromRequest(req, {
      eventType: 'dashboard.home_layout_saved', resourceType: 'dashboard_view', resourceId: id,
      details: { revision: saved.revision, widget_count: saved.widgets.length },
    });
    return { layout, revision: saved.revision };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
async function metric(user, id, rawFilters = {}) {
  const definition = (await catalog(user)).find((row) => row.id === id && row.state === 'available');
  if (!definition) fail(403, 'Metric is unavailable or outside your permissions');
  const filters = parseFilters(id, rawFilters);
  const scope = await authorizeFilters(user, id, filters);
  if (['control_health', 'assigned_work', 'audit_readiness'].includes(id)) return { ...await moduleMetric(user, id, definition, filters), applied_filters: filters, scope };
  if (id === 'vulnerabilities') return { ...await vulnerabilityMetric(user, definition, filters), applied_filters: filters, scope };
  if (id === 'cmdb') return { ...await assetMetric(user, definition, filters), applied_filters: filters, scope };
  let numerator, denominator;
  if (id === 'compliance') {
    const stats = (await queryDashboardStats(user.organization_id)).overall;
    numerator = stats.implemented + stats.satisfiedViaCrosswalk;
    denominator = stats.totalApplicable;
    return {
      value: denominator ? stats.compliancePercentage : null,
      numerator,
      denominator,
      unit: 'percent',
      calculated_at: new Date().toISOString(),
      definition,
      applied_filters: filters,
      scope,
    };
  }
  let row;
  if (id === 'risks') {
    const params = [user.organization_id], dates = dateCondition(filters, 'created_at', params);
    ({
      rows: [row],
    } = await pool.query(
      `SELECT count(*) FILTER(WHERE status<>'closed')::int AS numerator,count(*)::int AS denominator FROM risks WHERE organization_id=$1 AND ${dates}`,
      params,
    ));
  }
  if (id === 'poam') {
    const params = [user.organization_id], dates = dateCondition(filters, 'created_at', params);
    ({
      rows: [row],
    } = await pool.query(
      `SELECT count(*) FILTER(WHERE status IN ('open','in_progress','auditor_rejected'))::int AS numerator,count(*)::int AS denominator FROM poam_items WHERE organization_id=$1 AND ${dates}`,
      params,
    ));
  }
  return {
    value: row.numerator,
    numerator: row.numerator,
    denominator: row.denominator,
    unit: 'count',
    calculated_at: new Date().toISOString(),
    definition,
    applied_filters: filters,
    scope,
  };
}
async function options(user, kind, query = {}) {
  const metric = { engagements: 'audit_readiness' }[kind];
  if (metric && !(await catalog(user)).some(row => row.id === metric && row.state === 'available'))
    fail(403, 'Selected module access is unavailable.');
  return scopeOptions(user, kind, query);
}
module.exports = { read, save, metric, catalog, options };
