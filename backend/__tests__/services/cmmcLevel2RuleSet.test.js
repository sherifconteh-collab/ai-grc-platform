'use strict';

const { objectives: catalog } = require('../../scripts/lib/frameworks/cmmc_objectives');
const { buildLevel2RuleSet, FIVE_POINT, THREE_POINT, NEVER_POAM } = require('../../src/config/cmmcLevel2RuleSet');
const { scorePackage, validateRuleSet } = require('../../src/services/cmmcScoringService');

const practiceByRequirement = {};
for (const o of catalog) practiceByRequirement[o.requirement] = o.practice;
const objectives = catalog.map((o) => ({ practice: o.practice, label: o.label }));
const ruleSet = buildLevel2RuleSet(practiceByRequirement);

const allMetResponses = () => catalog.map((o) => ({ practice_id: o.practice, objective_label: o.label, determination: 'met' }));
const withNotMet = (requirements) => allMetResponses().map((r) => (
  requirements.some((req) => r.practice_id.endsWith(`-${req}`)) ? { ...r, determination: 'not_met' } : r));
const score = (responses, adjustments) => scorePackage({ responses, ruleSet, objectives, adjustments });
const id = (requirement) => practiceByRequirement[requirement];

describe('Level 2 rule set against the real objective catalog', () => {
  test('has 110 practices, passes validation and cites its sources', () => {
    expect(Object.keys(ruleSet.practices)).toHaveLength(110);
    expect(validateRuleSet(ruleSet, objectives)).toEqual([]);
    expect(ruleSet.citation).toMatch(/170\.24/);
    expect(ruleSet.citation).toMatch(/Methodology/);
  });

  test('point lists match the published counts: 42 five-point, 14 three-point, 2 partial, 51 one-point, 1 gating', () => {
    const values = Object.values(ruleSet.practices).map((p) => p.points);
    expect(FIVE_POINT).toHaveLength(42);
    expect(THREE_POINT).toHaveLength(14);
    expect(values.filter((v) => v === 5)).toHaveLength(44);
    expect(values.filter((v) => v === 3)).toHaveLength(14);
    expect(values.filter((v) => v === 1)).toHaveLength(51);
    expect(values.filter((v) => v === 0)).toHaveLength(1);
  });

  test('all requirements met scores 110, complete', () => {
    const result = score(allMetResponses());
    expect(result.score).toBe(110);
    expect(result.complete).toBe(true);
    expect(result.allMet).toBe(true);
  });

  test('worked examples from the methodology: 3.1.1 costs 5, 3.8.2 costs 3, 3.5.5 costs 1', () => {
    expect(score(withNotMet(['3.1.1'])).score).toBe(105);
    expect(score(withNotMet(['3.8.2'])).score).toBe(107);
    expect(score(withNotMet(['3.5.5'])).score).toBe(109);
  });

  test('MFA: 5 points when not met, 3 only when the assessor confirms remote and privileged coverage', () => {
    const responses = withNotMet(['3.5.3']);
    expect(score(responses).score).toBe(105);
    expect(score(responses, [{ practice: id('3.5.3'), deduct: 3 }]).score).toBe(107);
    const privilegedOnly = allMetResponses().map((r) => (
      r.practice_id === id('3.5.3') && r.objective_label === '3.5.3[d]' ? { ...r, determination: 'not_met' } : r));
    expect(score(privilegedOnly).score).toBe(105);
  });

  test('a missing system security plan blocks completion even when every objective is answered', () => {
    const result = score(withNotMet(['3.12.4']));
    expect(result.complete).toBe(false);
    expect(result.blockedBy).toEqual([id('3.12.4')]);
    expect(result.conditionalEligible).toBe(false);
    expect(score(allMetResponses()).blockedBy).toEqual([]);
  });

  test('FIPS encryption: 5 when not employed, 3 only when the assessor selects the partial deduction', () => {
    const responses = withNotMet(['3.13.11']);
    expect(score(responses).score).toBe(105);
    expect(score(responses, [{ practice: id('3.13.11'), deduct: 3 }]).score).toBe(107);
    expect(() => score(responses, [{ practice: id('3.13.11'), deduct: 2 }])).toThrow('Adjustment not allowed');
    expect(() => score(responses, [{ practice: id('3.1.1'), deduct: 3 }])).toThrow('Adjustment not allowed');
  });

  test('conditional status needs a score of at least 88 and only 1-point POA&M items', () => {
    const onePointItems = ['3.1.3', '3.1.4', '3.1.6'];
    const result = score(withNotMet(onePointItems));
    expect(result.score).toBe(107);
    expect(result.poamEligible).toBe(true);
    expect(result.conditionalEligible).toBe(true);
    expect(result.closeoutDays).toBe(180);
  });

  test('a 3-point or 5-point requirement on the POA&M blocks conditional status', () => {
    expect(score(withNotMet(['3.8.2'])).conditionalEligible).toBe(false);
    expect(score(withNotMet(['3.1.1'])).poamEligible).toBe(false);
  });

  test('3.13.11 may be on a POA&M only when encryption is employed but not FIPS-validated', () => {
    const responses = withNotMet(['3.13.11']);
    expect(score(responses).conditionalEligible).toBe(false);
    expect(score(responses, [{ practice: id('3.13.11'), deduct: 3 }]).conditionalEligible).toBe(true);
  });

  test.each(NEVER_POAM)('%s can never be on a POA&M', (requirement) => {
    const result = score(withNotMet([requirement]));
    expect(result.poamEligible).toBe(false);
    expect(result.conditionalEligible).toBe(false);
  });

  test('a score under 88 blocks conditional status even with 1-point items only', () => {
    const onePoint = Object.entries(ruleSet.practices).filter(([, p]) => p.points === 1 && p.poamEligible).map(([practice]) => practice);
    const requirements = onePoint.map((practice) => practice.split('-').pop()).slice(0, 23);
    const result = score(withNotMet(requirements));
    expect(result.score).toBe(110 - 23);
    expect(result.conditionalEligible).toBe(false);
  });
});
