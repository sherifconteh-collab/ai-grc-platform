'use strict';

/**
 * CMMC assessment scoring. Pure functions only: no database access and no hard-coded point values,
 * thresholds or day counts. Everything rule-specific comes from a versioned rule set (see
 * docs/execution/cmmc-assessment/SPEC.md, section 6, and SOURCES.md) so a change in the published
 * rules is a data change, not a code change.
 *
 * A practice is met only when every one of its assessment objectives is met, or is not applicable
 * where the rule set allows that. The score is a self-assessment score. It is never a
 * certification, and nothing here produces or implies a certification decision.
 *
 * Rule set shape:
 *   {
 *     code, version, level: 'level_1' | 'level_2', citation, retrievedAt,
 *     scoring: 'points' | 'all_met',
 *     maxScore,                              // points scoring only
 *     practices: {
 *       '<practice id>': {
 *         points,                            // points deducted when the practice is not met
 *         naAllowed,                         // a not-applicable objective still counts as met
 *         poamEligible,                      // may remain open on a POA&M for conditional status
 *         partial: [{ requiresMet: [labels], deduct }],  // smaller deduction when these are met
 *         poamMaxPoints,                     // optional: eligible only when the deduction is at most this
 *         assessorDeductions,                // optional: deductions an assessor may select (adjustments)
 *         prerequisite                       // optional: when not met the assessment cannot be completed
 *       }
 *     },
 *     conditional: { minScore, closeoutDays } | null
 *   }
 */

const DETERMINATIONS = Object.freeze(['met', 'not_met', 'not_applicable', 'not_assessed']);
const SCORING_MODES = Object.freeze(['points', 'all_met']);

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

/**
 * Check a rule set against the objectives it will be applied to.
 * @returns {string[]} problems; empty when the rule set is usable
 */
function validateRuleSet(ruleSet, objectives = []) {
  const problems = [];
  if (!ruleSet || typeof ruleSet !== 'object') return ['rule set is missing'];
  for (const field of ['code', 'version', 'level', 'citation', 'retrievedAt']) {
    if (!ruleSet[field] || typeof ruleSet[field] !== 'string') problems.push(`rule set has no ${field}`);
  }
  if (!SCORING_MODES.includes(ruleSet.scoring)) problems.push(`scoring must be one of: ${SCORING_MODES.join(', ')}`);
  if (ruleSet.scoring === 'points' && !isNonNegativeInteger(ruleSet.maxScore)) problems.push('maxScore must be a non-negative integer');
  if (!ruleSet.practices || typeof ruleSet.practices !== 'object' || !Object.keys(ruleSet.practices).length) {
    problems.push('rule set lists no practices');
    return problems;
  }
  // An empty catalog is missing assessment data, not evidence that every practice is met.
  if (!Array.isArray(objectives) || !objectives.length) {
    problems.push('assessment objectives must be a non-empty array');
    return problems;
  }

  const objectiveLabels = new Map();
  for (const objective of objectives) {
    if (!objective || typeof objective.practice !== 'string' || !objective.practice.trim()
      || typeof objective.label !== 'string' || !objective.label.trim()) {
      problems.push('Invalid assessment objective: practice and label must be non-empty strings');
      continue;
    }
    if (!objectiveLabels.has(objective.practice)) objectiveLabels.set(objective.practice, new Set());
    if (objectiveLabels.get(objective.practice).has(objective.label)) {
      problems.push(`Duplicate assessment objective: ${objective.practice} ${objective.label}`);
    }
    objectiveLabels.get(objective.practice).add(objective.label);
  }

  for (const [practice, rule] of Object.entries(ruleSet.practices)) {
    if (!objectiveLabels.has(practice)) problems.push(`${practice} has no assessment objectives`);
    if (ruleSet.scoring === 'points' && !isNonNegativeInteger(rule.points)) problems.push(`${practice} points must be a non-negative integer`);
    if (typeof rule.poamEligible !== 'boolean') problems.push(`${practice} poamEligible must be true or false`);
    if (rule.prerequisite !== undefined && typeof rule.prerequisite !== 'boolean') problems.push(`${practice} prerequisite must be true or false`);
    if (rule.poamMaxPoints !== undefined && !isNonNegativeInteger(rule.poamMaxPoints)) problems.push(`${practice} poamMaxPoints must be a non-negative integer`);
    for (const deduct of rule.assessorDeductions || []) {
      if (!isNonNegativeInteger(deduct) || deduct >= rule.points) problems.push(`${practice} assessorDeductions must be smaller non-negative integers`);
    }
    for (const partial of rule.partial || []) {
      if (!isNonNegativeInteger(partial.deduct) || partial.deduct >= rule.points) problems.push(`${practice} partial deduct must be a smaller non-negative integer`);
      for (const label of partial.requiresMet || []) {
        if (!(objectiveLabels.get(practice) || new Set()).has(label)) problems.push(`${practice} partial rule names unknown objective ${label}`);
      }
    }
  }
  const conditional = ruleSet.conditional;
  if (conditional) {
    if (ruleSet.scoring === 'points' && !Number.isInteger(conditional.minScore)) problems.push('conditional.minScore must be an integer');
    if (!isNonNegativeInteger(conditional.closeoutDays)) problems.push('conditional.closeoutDays must be a non-negative integer');
  }
  return problems;
}

function determinationMap(responses) {
  const map = new Map();
  for (const response of responses || []) {
    if (!DETERMINATIONS.includes(response.determination)) {
      throw new Error(`Unknown determination: ${response.determination}`);
    }
    map.set(`${response.practice_id}|${response.objective_label}`, response.determination);
  }
  return map;
}

function objectivesByPractice(objectives) {
  const grouped = new Map();
  for (const objective of objectives) {
    if (!grouped.has(objective.practice)) grouped.set(objective.practice, []);
    grouped.get(objective.practice).push(objective);
  }
  return grouped;
}

function assessPractice(practice, rule, practiceObjectives, determinations) {
  const states = practiceObjectives.map((objective) => ({
    label: objective.label,
    determination: determinations.get(`${practice}|${objective.label}`) || 'not_assessed'
  }));
  const incompleteLabels = states.filter((s) => s.determination === 'not_assessed').map((s) => s.label);
  const notMetLabels = states.filter((s) => s.determination === 'not_met').map((s) => s.label);
  const naBlocked = !rule.naAllowed ? states.filter((s) => s.determination === 'not_applicable').map((s) => s.label) : [];
  const unmetLabels = [...notMetLabels, ...naBlocked];
  const isMet = incompleteLabels.length === 0 && unmetLabels.length === 0;
  return { states, incompleteLabels, unmetLabels, isMet };
}

function adjustmentMap(adjustments, ruleSet) {
  const map = new Map();
  for (const { practice, deduct } of adjustments || []) {
    const allowed = ruleSet.practices[practice] && ruleSet.practices[practice].assessorDeductions;
    if (!allowed || !allowed.includes(deduct)) throw new Error(`Adjustment not allowed for ${practice}: ${deduct}`);
    map.set(practice, deduct);
  }
  return map;
}

function deductionFor(rule, states) {
  const metLabels = new Set(states.filter((s) => s.determination === 'met' || (s.determination === 'not_applicable' && rule.naAllowed)).map((s) => s.label));
  const applicable = (rule.partial || []).filter((p) => (p.requiresMet || []).every((label) => metLabels.has(label)));
  return applicable.length ? Math.min(...applicable.map((p) => p.deduct)) : rule.points;
}

/**
 * Score a package.
 * @param {{ responses: Array<{practice_id, objective_label, determination}>, ruleSet: object, objectives: Array<{practice, label}> }} input
 */
function scorePackage({ responses, ruleSet, objectives, adjustments = [] }) {
  const problems = validateRuleSet(ruleSet, objectives);
  if (problems.length) throw new Error(`Invalid rule set: ${problems.join('; ')}`);

  const determinations = determinationMap(responses);
  const adjusted = adjustmentMap(adjustments, ruleSet);
  const grouped = objectivesByPractice(objectives);
  const unmet = [];
  const incomplete = [];
  const blockedBy = [];
  let deducted = 0;
  let met = 0;

  for (const practice of Object.keys(ruleSet.practices).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const rule = ruleSet.practices[practice];
    const result = assessPractice(practice, rule, grouped.get(practice) || [], determinations);
    if (result.incompleteLabels.length) incomplete.push({ practice, objectives: result.incompleteLabels });
    if (result.isMet) { met += 1; continue; }
    const base = ruleSet.scoring === 'points' ? deductionFor(rule, result.states) : 0;
    const points = adjusted.has(practice) ? Math.min(base, adjusted.get(practice)) : base;
    deducted += points;
    if (rule.prerequisite && !result.incompleteLabels.length) blockedBy.push(practice);
    unmet.push({
      practice,
      points,
      incomplete: result.incompleteLabels.length > 0,
      objectives: [...result.unmetLabels, ...result.incompleteLabels],
      poamEligible: rule.poamEligible && (rule.poamMaxPoints === undefined || points <= rule.poamMaxPoints)
    });
  }

  const complete = incomplete.length === 0 && blockedBy.length === 0;
  const total = Object.keys(ruleSet.practices).length;
  const score = ruleSet.scoring === 'points' ? ruleSet.maxScore - deducted : null;
  const poamEligible = complete && unmet.every((item) => item.poamEligible);
  const conditional = ruleSet.conditional;
  const conditionalEligible = Boolean(conditional)
    && complete
    && poamEligible
    && (ruleSet.scoring === 'points' ? score >= conditional.minScore : true);

  return {
    ruleSet: { code: ruleSet.code, version: ruleSet.version, level: ruleSet.level, citation: ruleSet.citation, retrievedAt: ruleSet.retrievedAt },
    scoring: ruleSet.scoring,
    score,
    maxScore: ruleSet.scoring === 'points' ? ruleSet.maxScore : null,
    practices: { total, met, unmet: unmet.length, incomplete: incomplete.length },
    allMet: complete && unmet.length === 0,
    blockedBy,
    complete,
    unmet,
    incomplete,
    poamEligible,
    conditionalEligible,
    closeoutDays: conditionalEligible ? conditional.closeoutDays : null
  };
}

module.exports = { DETERMINATIONS, SCORING_MODES, validateRuleSet, scorePackage };
