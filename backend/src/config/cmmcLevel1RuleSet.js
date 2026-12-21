'use strict';

// 32 CFR 170.15(c)(1), Table 2, retrieved from the official eCFR 2026-10-30.
// Fifteen FAR 52.204-21 requirements map to seventeen NIST requirements; the
// three PE rows are one FAR requirement, not three separate Level 1 practices.
const FAR_REQUIREMENTS = Object.freeze({
  '3.1.1': 'AC.L1-b.1.i', '3.1.2': 'AC.L1-b.1.ii', '3.1.20': 'AC.L1-b.1.iii', '3.1.22': 'AC.L1-b.1.iv',
  '3.5.1': 'IA.L1-b.1.v', '3.5.2': 'IA.L1-b.1.vi', '3.8.3': 'MP.L1-b.1.vii', '3.10.1': 'PE.L1-b.1.viii',
  '3.10.3': 'PE.L1-b.1.ix', '3.10.4': 'PE.L1-b.1.ix', '3.10.5': 'PE.L1-b.1.ix',
  '3.13.1': 'SC.L1-b.1.x', '3.13.5': 'SC.L1-b.1.xi', '3.14.1': 'SI.L1-b.1.xii',
  '3.14.2': 'SI.L1-b.1.xiii', '3.14.4': 'SI.L1-b.1.xiv', '3.14.5': 'SI.L1-b.1.xv',
});
function buildLevel1RuleSet() {
  return {
    code: 'cmmc_level_1_far_52_204_21', version: '32cfr170.15-2026-10-30', level: 'level_1',
    citation: '32 CFR 170.15(c)(1), Table 2 and 170.24(a); FAR 52.204-21(b)(1)', retrievedAt: '2026-10-30',
    scoring: 'all_met', practices: Object.fromEntries([...new Set(Object.values(FAR_REQUIREMENTS))].map(id => [id, { points: 0, naAllowed: true, poamEligible: false }])),
    conditional: null, assessmentIntervalYears: 1, affirmationIntervalYears: 1, evidenceRetentionYears: 6,
  };
}
module.exports = { FAR_REQUIREMENTS, buildLevel1RuleSet };
