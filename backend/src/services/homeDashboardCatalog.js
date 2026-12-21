// @tier: community
'use strict';

const { z } = require('zod');
const { filterSchema, parseFilters } = require('./homeDashboardFilters');
const CATALOG = Object.freeze([
  {
    id: 'compliance',
    title: 'Applicable control coverage',
    permission: 'controls.read',
    source: 'services/dashboardStats.js',
    formula: '(implemented + verified + crosswalk-satisfied) / applicable baseline controls × 100',
    denominator: 'In-scope controls excluding not applicable',
    window: 'Current state',
    coverage: 'Recorded control status; not independent assurance',
    visualizations: ['kpi', 'bar'],
    state: 'available',
    unit: 'percent',
  },
  {
    id: 'risks',
    title: 'Open risks',
    permission: 'risks.read',
    source: 'risks',
    formula: 'Count of records whose status is not closed',
    denominator: 'All organization risks',
    window: 'Current state',
    coverage: 'Recorded risks only',
    visualizations: ['kpi', 'bar'],
    state: 'available',
    unit: 'count',
  },
  {
    id: 'poam',
    title: 'Open POA&M items',
    permission: 'controls.read',
    source: 'poam_items',
    formula: 'Count of open, in-progress and auditor-rejected items',
    denominator: 'All organization POA&M records',
    window: 'Current state',
    coverage: 'Recorded remediation only',
    visualizations: ['kpi', 'bar'],
    state: 'available',
    unit: 'count',
  },
  {
    id: 'vulnerabilities',
    title: 'Unresolved vulnerability findings',
    permission: 'assets.read',
    source: 'vulnerability_findings; same active statuses as routes/vulnerabilities.js',
    formula: 'Count of open and in-progress findings, grouped by recorded severity',
    denominator: 'All recorded organization findings, including remediated, accepted-risk and false-positive records',
    window: 'Current recorded state',
    coverage: 'Imported findings only; accepted risk is not remediation. Latest stored last-seen time does not establish complete or current scan coverage',
    visualizations: ['kpi', 'bar'],
    state: 'available',
    unit: 'count',
  },
  {
    id: 'cmdb',
    title: 'Asset ownership and classification',
    permission: 'assets.read',
    source: 'assets and active same-organization users',
    formula: 'Assets with an active owner in this organization and nonblank classification / all recorded organization assets × 100',
    denominator: 'All recorded organization assets, including retired/decommissioned records',
    window: 'Current recorded metadata',
    coverage: 'Metadata presence only, not fleet completeness, classification correctness or security assurance. Missing-owner and missing-classification counts can overlap',
    visualizations: ['kpi', 'bar'],
    state: 'available',
    unit: 'percent',
  },
  ...[
    {
      id: 'control_health',
      title: 'Control health',
      permission: 'controls.read',
      source: 'services/controlHealth.js; shared scoreControl with baseline scoping',
      unit: 'score',
      formula:
        'Mean of existing scoreControl heuristic points for applicable controls in selected frameworks/baseline; first 5000 ordered controls maximum',
      denominator: 'Returned applicable controls in selected frameworks/baseline, maximum 5000; missing inputs retain shared scoring defaults',
      window: 'Current state',
      coverage: 'Heuristic points, not a compliance percentage or assurance. Not-applicable controls excluded; a full 5000-row batch is labeled possibly truncated',
    },
    {
      id: 'audit_readiness',
      title: 'Audit readiness',
      permission: 'assessments.read',
      source: 'audit_workpapers and same-organization audit_engagements; assessments.read',
      unit: 'percent',
      formula: 'Finalized workpapers / all recorded workpapers in one selected authorized engagement × 100',
      denominator: 'Eligible workpapers in the selected authorized engagement',
      window: 'Current engagement state',
      coverage: 'Workflow status only, not audit completeness or acceptance. Same-organization engagement access matches the assessment source; an explicit engagement is required',
    },
    {
      id: 'assigned_work',
      title: 'Assigned tasks',
      permission: 'dashboard.read',
      source: 'services/myWork.js shared with routes/myWork.js; original module permission/assignment gates',
      unit: 'count',
      formula:
        'Total returned My Work rows plus overdue, next-seven-days and approval groups; at most 50 rows from each authorized source',
      denominator: 'Returned authorized assignments; current sources cap each batch at 50',
      window: 'Current date and next seven days',
      coverage: 'Capped assigned work only, not an organization-wide backlog',
    },
  ].map((definition) => ({ ...definition, state: 'available', visualizations: ['kpi', 'bar'] })),
]);
const widget = z.strictObject({
  id: z.string().min(1).max(40),
  metric: z.enum(['compliance', 'risks', 'poam', 'vulnerabilities', 'cmdb', 'control_health', 'audit_readiness', 'assigned_work']),
  visualization: z.enum(['kpi', 'bar', 'table']),
  width: z.enum(['normal', 'wide']),
  threshold: z.number().finite().min(0).max(1000000).nullable(),
  filters: filterSchema.optional(),
}).superRefine((value, context) => {
  try { parseFilters(value.metric, value.filters || {}); }
  catch { context.addIssue({ code: 'custom', message: 'Unsupported filters for this metric.' }); }
});
const layoutSchema = z
  .strictObject({ schema_version: z.literal(1), widgets: z.array(widget).max(12) })
  .superRefine((value, context) => {
    if (new Set(value.widgets.map((row) => row.id)).size !== value.widgets.length)
      context.addIssue({ code: 'custom', message: 'Widget IDs must be unique' });
  });
function can(user, permission) {
  return (user.permissions || []).includes('*') || (user.permissions || []).includes(permission);
}
/** The first three available metrics the user can see. */
function defaultLayout(catalog) {
  return {
    schema_version: 1,
    widgets: catalog
      .filter((row) => row.state === 'available')
      .slice(0, 3)
      .map((row) => ({ id: row.id, metric: row.id, visualization: 'kpi', width: 'normal', threshold: null })),
  };
}
function parseLayout(input) {
  const result = layoutSchema.safeParse(input);
  if (!result.success) {
    const error = new Error('Invalid home layout: use schema version 1 and at most 12 bounded widgets');
    error.status = 400;
    throw error;
  }
  return result.data;
}
module.exports = { CATALOG, can, defaultLayout, parseLayout };
