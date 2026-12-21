'use strict';

const { scorePackage, validateRuleSet } = require('../../src/services/cmmcScoringService');
const { objectives, pointsRuleSet, allMetRuleSet, answer, allMet } = require('../fixtures/cmmcSyntheticRuleSet');

const score = (responses, ruleSet = pointsRuleSet) => scorePackage({ responses, ruleSet, objectives });
const withChange = (changes) => answer({
  ...Object.fromEntries(allMet.map((r) => [`${r.practice_id}|${r.objective_label}`, r.determination])),
  ...changes
});

describe('scorePackage with a points rule set', () => {
  test('all objectives met gives the maximum score and no unmet practices', () => {
    const result = score(allMet);
    expect(result.score).toBe(20);
    expect(result.allMet).toBe(true);
    expect(result.unmet).toEqual([]);
    expect(result.practices).toEqual({ total: 4, met: 4, unmet: 0, incomplete: 0 });
  });

  test('one unmet objective makes its whole practice unmet and deducts that practice\'s points', () => {
    const result = score(withChange({ 'T.L2-2|2[a]': 'not_met' }));
    expect(result.score).toBe(17);
    expect(result.unmet).toEqual([expect.objectContaining({ practice: 'T.L2-2', points: 3, objectives: ['2[a]'], poamEligible: true })]);
  });

  test('a partial rule deducts less when its listed objectives are met', () => {
    expect(score(withChange({ 'T.L2-3|3[c]': 'not_met' })).score).toBe(17);
    expect(score(withChange({ 'T.L2-3|3[a]': 'not_met' })).score).toBe(15);
  });

  test('not applicable counts as met only where the rule set allows it', () => {
    expect(score(withChange({ 'T.L2-2|2[a]': 'not_applicable' })).score).toBe(20);
    const blocked = score(withChange({ 'T.L2-4|4[a]': 'not_applicable' }));
    expect(blocked.score).toBe(19);
    expect(blocked.unmet[0]).toEqual(expect.objectContaining({ practice: 'T.L2-4', objectives: ['4[a]'] }));
  });

  test('an objective with no response is incomplete: the package is not complete and cannot be conditional', () => {
    const responses = answer({ 'T.L2-1|1[a]': 'met', 'T.L2-1|1[b]': 'met', 'T.L2-2|2[a]': 'met', 'T.L2-3|3[a]': 'met', 'T.L2-3|3[b]': 'met', 'T.L2-3|3[c]': 'met' });
    const result = score(responses);
    expect(result.complete).toBe(false);
    expect(result.incomplete).toEqual([{ practice: 'T.L2-4', objectives: ['4[a]'] }]);
    expect(result.conditionalEligible).toBe(false);
    expect(result.poamEligible).toBe(false);
    expect(result.allMet).toBe(false);
  });

  test('conditional eligibility needs every unmet practice to be POA&M eligible', () => {
    const ineligible = score(withChange({ 'T.L2-1|1[a]': 'not_met' }));
    expect(ineligible.score).toBe(15);
    expect(ineligible.poamEligible).toBe(false);
    expect(ineligible.conditionalEligible).toBe(false);
    expect(ineligible.closeoutDays).toBeNull();
  });

  test('the conditional threshold is inclusive at the minimum and exclusive below it', () => {
    const atMinimum = score(withChange({ 'T.L2-3|3[a]': 'not_met' }));
    expect(atMinimum.score).toBe(15);
    expect(atMinimum.conditionalEligible).toBe(true);
    expect(atMinimum.closeoutDays).toBe(100);
    const below = score(withChange({ 'T.L2-3|3[a]': 'not_met', 'T.L2-4|4[a]': 'not_met' }));
    expect(below.score).toBe(14);
    expect(below.conditionalEligible).toBe(false);
  });

  test('is deterministic and does not modify its inputs', () => {
    const responses = withChange({ 'T.L2-2|2[a]': 'not_met' });
    const snapshot = JSON.stringify({ responses, pointsRuleSet, objectives });
    const first = score(responses);
    const second = score(responses);
    expect(second).toEqual(first);
    expect(JSON.stringify({ responses, pointsRuleSet, objectives })).toBe(snapshot);
  });

  test('records the rule set it was scored under', () => {
    expect(score(allMet).ruleSet).toEqual(expect.objectContaining({ code: 'synthetic_points', version: 'test-1', citation: 'synthetic test data' }));
  });

  test('rejects an unknown determination', () => {
    expect(() => score(answer({ 'T.L2-1|1[a]': 'maybe' }))).toThrow('Unknown determination');
  });
});

describe('scorePackage with an all-met rule set (no points)', () => {
  const run = (changes) => scorePackage({ responses: withChange(changes), ruleSet: allMetRuleSet, objectives });

  test('has no numeric score and reports whether every practice is met', () => {
    const ok = run({});
    expect(ok.score).toBeNull();
    expect(ok.allMet).toBe(true);
    const bad = run({ 'T.L2-4|4[a]': 'not_met' });
    expect(bad.allMet).toBe(false);
    expect(bad.unmet.map((u) => u.practice)).toEqual(['T.L2-4']);
    expect(bad.conditionalEligible).toBe(false);
  });

  test('only practices in the rule set are assessed', () => {
    expect(run({}).practices.total).toBe(2);
  });
});

describe('validateRuleSet', () => {
  test('accepts the synthetic rule sets', () => {
    expect(validateRuleSet(pointsRuleSet, objectives)).toEqual([]);
    expect(validateRuleSet(allMetRuleSet, objectives)).toEqual([]);
  });

  test('requires a citation and retrieval date so rule data is never uncited', () => {
    const problems = validateRuleSet({ ...pointsRuleSet, citation: undefined, retrievedAt: '' }, objectives);
    expect(problems).toEqual(expect.arrayContaining(['rule set has no citation', 'rule set has no retrievedAt']));
  });

  test('rejects bad values and unknown objectives', () => {
    const bad = {
      ...pointsRuleSet,
      maxScore: -1,
      practices: {
        ...pointsRuleSet.practices,
        'T.L2-1': { points: 1.5, poamEligible: 'yes' },
        'T.L2-9': { points: 1, poamEligible: true },
        'T.L2-3': { points: 5, poamEligible: true, partial: [{ requiresMet: ['3[z]'], deduct: 9 }] }
      },
      conditional: { minScore: 1.5, closeoutDays: -2 }
    };
    const problems = validateRuleSet(bad, objectives).join('\n');
    expect(problems).toMatch(/maxScore must be a non-negative integer/);
    expect(problems).toMatch(/T\.L2-1 points must be a non-negative integer/);
    expect(problems).toMatch(/T\.L2-1 poamEligible must be true or false/);
    expect(problems).toMatch(/T\.L2-9 has no assessment objectives/);
    expect(problems).toMatch(/T\.L2-3 partial deduct must be a smaller non-negative integer/);
    expect(problems).toMatch(/names unknown objective 3\[z\]/);
    expect(problems).toMatch(/conditional\.minScore must be an integer/);
    expect(problems).toMatch(/conditional\.closeoutDays must be a non-negative integer/);
  });

  test('scorePackage refuses an invalid rule set', () => {
    expect(() => scorePackage({ responses: [], ruleSet: { ...pointsRuleSet, scoring: 'guess' }, objectives })).toThrow('Invalid rule set');
  });
});

describe('assessment objective catalog integrity', () => {
  test.each([
    ['empty', []],
    ['omitted', undefined],
    ['null', null],
    ['not an array', {}]
  ])('refuses an %s catalog instead of declaring every practice met', (_label, catalog) => {
    for (const ruleSet of [pointsRuleSet, allMetRuleSet]) {
      expect(() => scorePackage({ responses: [], ruleSet, objectives: catalog }))
        .toThrow('assessment objectives must be a non-empty array');
    }
  });

  test.each([
    null,
    { practice: '', label: '1[a]' },
    { practice: 'T.L2-1', label: '' },
    { practice: 'T.L2-1', label: 1 }
  ])('rejects malformed objective metadata: %j', (objective) => {
    expect(() => scorePackage({ responses: allMet, ruleSet: pointsRuleSet, objectives: [...objectives, objective] }))
      .toThrow('Invalid assessment objective');
  });

  test('rejects duplicate objective identities instead of counting ambiguous data', () => {
    expect(() => scorePackage({ responses: allMet, ruleSet: pointsRuleSet, objectives: [...objectives, objectives[0]] }))
      .toThrow('Duplicate assessment objective');
  });

  test('requires objective coverage for every practice selected by the rule set', () => {
    expect(() => scorePackage({
      responses: allMet,
      ruleSet: pointsRuleSet,
      objectives: objectives.filter(objective => objective.practice !== 'T.L2-1')
    })).toThrow('T.L2-1 has no assessment objectives');
  });
});
