// @tier: community
'use strict';
const pool = require('../config/database');
const { dateCondition } = require('./homeDashboardFilters');
// Shared home catalog checks assets.read before this fixed, org-bound query.
async function assetMetric(user, definition, filters = {}) {
  const params = [user.organization_id], dates = dateCondition(filters, 'a.created_at', params);
  const environment = filters.environment_id ? (params.push(filters.environment_id), `AND a.environment_id=$${params.length}`) : '';
  const { rows: [row] } = await pool.query(`
    WITH coverage AS (
      SELECT EXISTS(SELECT 1 FROM users u WHERE u.id=a.owner_id
        AND u.organization_id=a.organization_id AND u.is_active=true) AS owned,
        COALESCE(a.security_classification,'') ~ '[^[:space:]]' AS classified
      FROM assets a WHERE a.organization_id=$1 AND ${dates} ${environment}
    ) SELECT COUNT(*)::int AS denominator,
      COUNT(*) FILTER(WHERE owned AND classified)::int AS numerator,
      COUNT(*) FILTER(WHERE NOT owned)::int AS missing_owner,
      COUNT(*) FILTER(WHERE NOT classified)::int AS missing_classification
    FROM coverage`, params);
  return {
    value: row.denominator ? Math.round(row.numerator / row.denominator * 1000) / 10 : null,
    numerator: row.numerator, denominator: row.denominator, unit: 'percent',
    calculated_at: new Date().toISOString(), definition,
    breakdown_label: 'Asset metadata completeness details',
    breakdown: [{ label: 'Complete metadata', value: row.numerator },
      { label: 'Owner missing, inactive or outside organization', value: row.missing_owner },
      { label: 'Classification missing', value: row.missing_classification }],
  };
}
module.exports = { assetMetric };
