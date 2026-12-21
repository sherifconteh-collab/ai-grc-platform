'use strict';
const { FAR_REQUIREMENTS, buildLevel1RuleSet } = require('../../src/config/cmmcLevel1RuleSet');
const { scorePackage, validateRuleSet } = require('../../src/services/cmmcScoringService');
const source = require('../../scripts/lib/frameworks/cmmc_objectives');
const objectives = source.objectives.filter(row => FAR_REQUIREMENTS[row.requirement])
  .map(row => ({ practice: FAR_REQUIREMENTS[row.requirement], label: row.label }));
const responses = objectives.map(row => ({ practice_id: row.practice, objective_label: row.label, determination: 'met' }));
const rules = buildLevel1RuleSet();
test('official Table2 maps seventeen NIST requirements into fifteen FAR practices', () => {
  expect(Object.keys(FAR_REQUIREMENTS)).toHaveLength(17);
  expect(Object.keys(rules.practices)).toHaveLength(15);
  expect(validateRuleSet(rules, objectives)).toEqual([]);
  expect(new Set(objectives.map(row => row.practice+'|'+row.label)).size).toBe(objectives.length);
});
test('fully determined Level1 is all-met rather than an invented SPRS numerical score', () => {
  const score = scorePackage({ ruleSet: rules, objectives, responses });
  expect(score.allMet).toBe(true); expect(score.score).toBeNull(); expect(score.maxScore).toBeNull();
  expect(score.conditionalEligible).toBe(false); expect(score.practices.total).toBe(15);
});
test.each(['3.10.3[a]','3.10.4[a]','3.10.5[a]'])('a failure in %s fails the combined PE FAR requirement', label => {
  const score = scorePackage({ ruleSet: rules, objectives, responses: responses.map(row => row.objective_label===label ? { ...row, determination: 'not_met' } : row) });
  expect(score.allMet).toBe(false); expect(score.unmet).toHaveLength(1);
  expect(score.unmet[0].practice).toBe('PE.L1-b.1.ix'); expect(score.poamEligible).toBe(false);
});
test('missing one objective cannot produce complete Level1 self-assessment', () => {
  const score = scorePackage({ ruleSet: rules, objectives, responses: responses.slice(1) });
  expect(score.complete).toBe(false); expect(score.allMet).toBe(false);
});
