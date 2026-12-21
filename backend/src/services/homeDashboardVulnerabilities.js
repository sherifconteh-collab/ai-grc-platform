// @tier: community
'use strict';
const pool = require('../config/database');
const { dateCondition } = require('./homeDashboardFilters');
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info', 'other'];
// Caller rechecks assets.read (the vulnerabilities route's permission) through the shared home catalog first.
// Active statuses match the existing findings summary; accepted risk is not remediation.
async function vulnerabilityMetric(user, definition, filters = {}) {
  const params = [user.organization_id], dates = dateCondition(filters, 'detected_at', params);
  const environment = filters.environment_id ? (params.push(filters.environment_id), `AND EXISTS(SELECT 1 FROM assets a WHERE a.id=vulnerability_findings.asset_id AND a.organization_id=vulnerability_findings.organization_id AND a.environment_id=$${params.length})`) : '';
  const { rows: [row] } = await pool.query(`
    SELECT COUNT(*)::int AS denominator,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress'))::int AS numerator,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity)='critical')::int AS critical,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity)='high')::int AS high,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity)='medium')::int AS medium,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity)='low')::int AS low,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity)='info')::int AS info,
      COUNT(*) FILTER (WHERE status IN ('open','in_progress') AND lower(severity) NOT IN ('critical','high','medium','low','info'))::int AS other,
      MAX(last_seen_at) AS latest_recorded_at, COUNT(DISTINCT source)::int AS source_count
    FROM vulnerability_findings WHERE organization_id=$1 AND ${dates} ${environment}`, params);
  return {
    value: row.numerator, numerator: row.numerator, denominator: row.denominator,
    unit: 'count', calculated_at: new Date().toISOString(), definition,
    breakdown_label: 'Unresolved findings by recorded severity',
    breakdown: SEVERITIES.map(label => ({ label, value: row[label] })),
    source_observation: {
      latest_recorded_at: row.latest_recorded_at ? new Date(row.latest_recorded_at).toISOString() : null,
      source_count: row.source_count,
    },
  };
}
module.exports = { vulnerabilityMetric };
