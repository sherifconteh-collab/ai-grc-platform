'use strict';

/**
 * SYNTHETIC TEST DATA. These practices, point values and thresholds are invented to exercise the
 * scoring code. They are not the DoD Assessment Methodology values and must never be used as
 * rule data. Real rule data needs verified citations (docs/execution/cmmc-assessment/SOURCES.md).
 */

const objectives = [
  { practice: 'T.L2-1', label: '1[a]' }, { practice: 'T.L2-1', label: '1[b]' },
  { practice: 'T.L2-2', label: '2[a]' },
  { practice: 'T.L2-3', label: '3[a]' }, { practice: 'T.L2-3', label: '3[b]' }, { practice: 'T.L2-3', label: '3[c]' },
  { practice: 'T.L2-4', label: '4[a]' }
];

const pointsRuleSet = {
  code: 'synthetic_points',
  version: 'test-1',
  level: 'level_2',
  citation: 'synthetic test data',
  retrievedAt: '2000-01-01',
  scoring: 'points',
  maxScore: 20,
  practices: {
    'T.L2-1': { points: 5, naAllowed: false, poamEligible: false },
    'T.L2-2': { points: 3, naAllowed: true, poamEligible: true },
    'T.L2-3': { points: 5, naAllowed: false, poamEligible: true, partial: [{ requiresMet: ['3[a]', '3[b]'], deduct: 3 }] },
    'T.L2-4': { points: 1, naAllowed: false, poamEligible: true }
  },
  conditional: { minScore: 15, closeoutDays: 100 }
};

const allMetRuleSet = {
  code: 'synthetic_all_met',
  version: 'test-1',
  level: 'level_1',
  citation: 'synthetic test data',
  retrievedAt: '2000-01-01',
  scoring: 'all_met',
  practices: {
    'T.L2-2': { points: 0, naAllowed: false, poamEligible: false },
    'T.L2-4': { points: 0, naAllowed: false, poamEligible: false }
  },
  conditional: null
};

function answer(map) {
  return Object.entries(map).map(([key, determination]) => {
    const [practice_id, objective_label] = key.split('|');
    return { practice_id, objective_label, determination };
  });
}

const allMet = answer({
  'T.L2-1|1[a]': 'met', 'T.L2-1|1[b]': 'met', 'T.L2-2|2[a]': 'met',
  'T.L2-3|3[a]': 'met', 'T.L2-3|3[b]': 'met', 'T.L2-3|3[c]': 'met', 'T.L2-4|4[a]': 'met'
});

module.exports = { objectives, pointsRuleSet, allMetRuleSet, answer, allMet };
