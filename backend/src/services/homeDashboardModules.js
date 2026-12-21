// @tier: community
'use strict';
const pool = require('../config/database');
const { loadMyWork } = require('../routes/myWork');
const { fetchControlRows, scoreControl, CONTROL_HEALTH_MAX_ROWS } = require('../routes/controlHealth');
// Shared home catalog and scope authorization run before these fixed adapters.
async function moduleMetric(user, id, definition, filters) {
  const base = { definition };
  if (id === 'assigned_work') {
    const { summary, coverage } = await loadMyWork(user);
    return { ...base, calculated_at: new Date().toISOString(), value: summary.total, numerator: summary.total, denominator: summary.total, unit: 'count',
      source_coverage: coverage, breakdown_label: 'Returned assigned work', breakdown: [
        { label: 'Overdue', value: summary.overdue }, { label: 'Due within seven days', value: summary.due_this_week },
        { label: 'Approvals', value: summary.approvals }] };
  }
  if (id === 'control_health') {
    const rows = await fetchControlRows(user.organization_id);
    const scored = rows.map(scoreControl), total = scored.reduce((sum, row) => sum + row.score, 0);
    return { ...base, calculated_at: new Date().toISOString(), value: scored.length ? Math.round(total / scored.length * 10) / 10 : null,
      numerator: total, denominator: scored.length, unit: 'score',
      source_coverage: { per_source_limit: CONTROL_HEALTH_MAX_ROWS, possibly_truncated: rows.length === CONTROL_HEALTH_MAX_ROWS },
      breakdown_label: 'Recorded control health ratings', breakdown: ['strong', 'good', 'watch', 'weak'].map(label => ({ label, value: scored.filter(row => row.rating === label).length })) };
  }
  // audit_readiness: one explicitly chosen, same-organization engagement.
  const context = filters.engagement_id;
  if (!context) return { ...base, calculated_at: new Date().toISOString(), value: null, numerator: 0, denominator: 0, unit: 'percent',
    unavailable_reason: 'Choose an engagement in Customize scorecards.' };
  const { rows: [row] } = await pool.query(`
    SELECT COUNT(w.id)::int AS denominator,COUNT(w.id) FILTER(WHERE w.status='finalized')::int AS numerator
    FROM audit_workpapers w JOIN audit_engagements e ON e.id=w.engagement_id AND e.organization_id=w.organization_id
    WHERE w.organization_id=$1 AND e.id=$2`, [user.organization_id, context]);
  return { ...base, calculated_at: new Date().toISOString(), value: row.denominator ? Math.round(row.numerator / row.denominator * 1000) / 10 : null,
    numerator: row.numerator, denominator: row.denominator, unit: 'percent' };
}
module.exports = { moduleMetric };
