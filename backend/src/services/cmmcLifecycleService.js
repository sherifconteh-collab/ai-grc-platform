'use strict';

/**
 * CMMC assessment lifecycle: phases, statuses and the gate each forward move must pass
 * (docs/execution/cmmc-assessment/SPEC.md, section 5). Pure functions; the route loads the facts.
 *
 * Gates for phases that depend on tables not yet built are reported as unavailable, so a package
 * cannot skip a gate that does not exist yet. Each later pull request replaces its gate.
 */

const PHASES = Object.freeze([
  'prepare_scope', 'self_assess', 'remediate', 'affirm_or_request', 'assessor_review', 'decision', 'maintain'
]);
const STATUSES = Object.freeze(['not_started', 'in_progress', 'conditional', 'final', 'expired', 'withdrawn']);
const LEVELS = Object.freeze(['level_1', 'level_2']);
const SCOPE_CATEGORIES = Object.freeze([
  'cui_asset', 'security_protection_asset', 'contractor_risk_managed_asset', 'specialized_asset', 'out_of_scope'
]);

const NOT_YET_AVAILABLE = Object.freeze({
  self_assess: 'objective determinations are not available yet',
  remediate: 'score snapshots are not available yet',
  affirm_or_request: 'package exports are not available yet',
  assessor_review: 'decision recording is not available yet',
  decision: 'decision recording is not available yet'
});

/**
 * @param {{ from: string, to: string, action: string, facts: { scopeVersion: object|null, inScopeAssetCount: number } }} input
 * @returns {string[]} unmet conditions; empty when the move is allowed
 */
function gateProblems({ from, to, action, facts }) {
  if (action !== 'advance') return [];
  if (from === 'prepare_scope' && to === 'self_assess') {
    const problems = [];
    const scope = facts && facts.scopeVersion;
    if (!scope || !String(scope.boundary_text || '').trim()) problems.push('a scope version with a boundary description is required');
    if (!facts || !(facts.inScopeAssetCount > 0)) problems.push('at least one in-scope asset is required');
    return problems;
  }
  if (from === 'self_assess' && to === 'remediate') {
    if (facts?.assessment_error) return [facts.assessment_error];
    const coverage = facts?.coverage;
    if (!coverage || coverage.total <= 0 || !coverage.ready_for_remediation) return ['All objectives need determinations, separate-person review and current linked evidence before remediation'];
    return [];
  }
  if(from==='remediate'&&to==='affirm_or_request') return facts?.current_score&&facts?.current_export ? [] : ['A current reviewed score and evidence export are required'];
  if(from==='affirm_or_request'&&to==='assessor_review') return facts?.current_export ? [] : ['A current assessment export is required'];
  if(from==='assessor_review'&&to==='decision') return facts?.current_decision ? [] : ['Record a current independent assessment decision'];
  if(from==='decision'&&to==='maintain') return facts?.current_score&&facts?.current_decision&&['conditional','final'].includes(facts?.disposition?.state) ? [] : ['A current decision and unexpired affirmation are required'];
  return [`${from} to ${to}: ${NOT_YET_AVAILABLE[to] || 'this transition is not available yet'}`];
}

module.exports = { PHASES, STATUSES, LEVELS, SCOPE_CATEGORIES, gateProblems };
