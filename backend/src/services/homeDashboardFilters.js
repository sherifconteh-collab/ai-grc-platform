// @tier: community
'use strict';
const { z } = require('zod');
const pool = require('../config/database');
const SUPPORTED = Object.freeze({
  audit_readiness: ['engagement_id'],
  risks: ['from', 'to'], poam: ['from', 'to'],
  vulnerabilities: ['from', 'to', 'environment_id'], cmdb: ['from', 'to', 'environment_id'],
});
const date = z.iso.date().refine(value => value >= '1900-01-01' && value <= '2100-12-31');
const filterSchema = z.strictObject({ from: date.optional(), to: date.optional(),
  engagement_id: z.uuid().optional(), environment_id: z.uuid().optional() }).superRefine((value, ctx) => {
  if (Boolean(value.from) !== Boolean(value.to) || (value.from && value.to &&
    (value.from > value.to || Date.parse(value.to) - Date.parse(value.from) > 365 * 86400000)))
    ctx.addIssue({ code: 'custom', message: 'Choose both dates, ordered within at most 366 days.' });
});
function fail(status, message) { const error = new Error(message); error.status = status; throw error; }
function can(user, permission) { return (user.permissions || []).some(value => value === '*' || value === permission); }
function supportedFilters(metric, user) {
  return (SUPPORTED[metric] || []).filter(key => key !== 'environment_id' || can(user, 'assets.read'));
}
function parseFilters(metric, raw = {}) {
  const result = filterSchema.safeParse(raw);
  if (!result.success || Object.keys(result.data).some(key => !(SUPPORTED[metric] || []).includes(key)))
    fail(400, 'Use supported scopes and both valid recorded dates within at most 366 days.');
  return result.data;
}
async function authorizeFilters(user, metric, filters = {}, db = pool) {
  parseFilters(metric, filters);
  const scope = {};
  if (filters.environment_id) {
    if (!can(user, 'assets.read')) fail(403, 'Asset permission is required for an environment filter.');
    const result = await db.query('SELECT id,left(name,200) AS label FROM environments WHERE organization_id=$1 AND id=$2', [user.organization_id, filters.environment_id]);
    if (!result.rows.length) fail(404, 'Selected environment is unavailable.');
    scope.environment_label = result.rows[0].label;
  }
  if (filters.engagement_id) {
    const result = await db.query('SELECT id,left(name,200) AS label FROM audit_engagements WHERE organization_id=$1 AND id=$2', [user.organization_id, filters.engagement_id]);
    if (!result.rows.length) fail(404, 'Selected engagement is unavailable.');
    scope.engagement_label = result.rows[0].label;
  }
  return scope;
}
// Column names come exclusively from adapter source code, never request data.
function dateCondition(filters, column, params) {
  if (!filters.from) return 'true';
  params.push(filters.from, filters.to);
  return `${column} >= $${params.length - 1}::date AND ${column} < ($${params.length}::date + interval '1 day')`;
}
async function scopeOptions(user, kind, raw = {}) {
  const query = z.strictObject({ search: z.string().max(80).optional() }).safeParse(raw);
  if (!query.success) fail(400, 'Scope choices accept only a bounded name search.');
  const search = `%${query.data.search || ''}%`;
  if (kind === 'engagements') return (await pool.query(`SELECT id,left(name,200) AS label FROM audit_engagements
    WHERE organization_id=$1 AND name ILIKE $2 ORDER BY name,id LIMIT 100`, [user.organization_id, search])).rows;
  if (kind === 'environments') {
    if (!can(user, 'assets.read')) fail(403, 'Asset permission is required.');
    return (await pool.query('SELECT id,left(name,200) AS label FROM environments WHERE organization_id=$1 AND name ILIKE $2 ORDER BY name,id LIMIT 100', [user.organization_id, search])).rows;
  }
  fail(400, 'Unknown scope options.');
}
async function visibleWidgets(user, widgets, allowed, db = pool) {
  const result = [];
  for (const widget of widgets) {
    if (!allowed.has(widget.metric)) continue;
    try { await authorizeFilters(user, widget.metric, widget.filters || {}, db); result.push(widget); }
    catch (error) { if (![403, 404].includes(error.status)) throw error; }
  }
  return result;
}
module.exports = { filterSchema, parseFilters, authorizeFilters, supportedFilters, dateCondition, scopeOptions, visibleWidgets };
