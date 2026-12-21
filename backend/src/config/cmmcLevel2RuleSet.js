'use strict';

/**
 * CMMC Level 2 scoring rule set, transcribed from two primary sources:
 *  - 32 CFR 170.24(c)(2) and 170.21 (CFR 2025 title 32 vol 1, edition of 7-1-25, 90 FR 2025)
 *  - NIST SP 800-171 DoD Assessment Methodology, Version 1.2.1, 24 June 2020, section 5 and Annex A
 * The point lists below are copied from section 5(d) of the methodology and agree with the
 * lists in 170.24(c)(2)(i). Change them only with a new citation recorded in
 * docs/execution/cmmc-assessment/SOURCES.md.
 */

const FIVE_POINT = [
  '3.1.1', '3.1.2', '3.2.1', '3.2.2', '3.3.1', '3.4.1', '3.4.2', '3.5.1', '3.5.2', '3.6.1', '3.6.2',
  '3.7.2', '3.8.3', '3.9.2', '3.10.1', '3.10.2', '3.12.1', '3.12.3', '3.13.1', '3.13.2', '3.14.1',
  '3.14.2', '3.14.3',
  '3.1.12', '3.1.13', '3.1.16', '3.1.17', '3.1.18', '3.3.5', '3.4.5', '3.4.6', '3.4.7', '3.4.8',
  '3.5.10', '3.7.5', '3.8.7', '3.11.2', '3.13.5', '3.13.6', '3.13.15', '3.14.4', '3.14.6'
];
const THREE_POINT = [
  '3.3.2', '3.7.1', '3.8.1', '3.8.2', '3.9.1', '3.11.1', '3.12.2',
  '3.1.5', '3.1.19', '3.7.4', '3.8.8', '3.13.8', '3.14.5', '3.14.7'
];
// IA.L2-3.5.3 and SC.L2-3.13.11 score 5 when not met and 3 when partially effective.
const PARTIAL_SCORED = ['3.5.3', '3.13.11'];
// 170.21(a)(2)(iii): never allowed on a POA&M.
const NEVER_POAM = ['3.1.20', '3.1.22', '3.12.4', '3.10.3', '3.10.4', '3.10.5'];
// CA.L2-3.12.4 has no point value; its absence means the assessment cannot be completed.
const GATING = ['3.12.4'];

function valueFor(requirement) {
  if (GATING.includes(requirement)) return 0;
  if (PARTIAL_SCORED.includes(requirement) || FIVE_POINT.includes(requirement)) return 5;
  if (THREE_POINT.includes(requirement)) return 3;
  return 1;
}

function buildPractice(requirement) {
  const points = valueFor(requirement);
  const poamBlocked = NEVER_POAM.includes(requirement);
  const entry = {
    points,
    naAllowed: true,
    // 170.21(a)(2)(ii): only 1-point requirements, plus 3.13.11 when its deduction is 3.
    poamEligible: !poamBlocked && (points <= 1 || requirement === '3.13.11')
  };
  // Partial credit depends on facts the objectives do not capture (MFA for remote and privileged
  // users only; encryption employed but not FIPS-validated), so the assessor selects it explicitly.
  if (PARTIAL_SCORED.includes(requirement)) entry.assessorDeductions = [3];
  if (requirement === '3.13.11') entry.poamMaxPoints = 3;
  // 170.24(c)(2)(i)(B)(5): without an up-to-date SSP the assessment cannot be completed.
  if (GATING.includes(requirement)) entry.prerequisite = true;
  return entry;
}

/** Build the rule set for the given requirement numbers (for example from the objective catalog). */
function buildLevel2RuleSet(practiceByRequirement) {
  const practices = {};
  for (const [requirement, practiceId] of Object.entries(practiceByRequirement)) {
    practices[practiceId] = buildPractice(requirement);
  }
  return {
    code: 'cmmc_level_2_dod_methodology_v1_2_1',
    version: '1.2.1+32cfr170-2025',
    level: 'level_2',
    citation: '32 CFR 170.24(c)(2), 170.21; NIST SP 800-171 DoD Assessment Methodology v1.2.1 (2020-06-24) s.5, Annex A',
    retrievedAt: '2026-10-26',
    scoring: 'points',
    maxScore: 110,
    practices,
    conditional: { minScore: 88, closeoutDays: 180 }
  };
}

module.exports = { buildLevel2RuleSet, FIVE_POINT, THREE_POINT, PARTIAL_SCORED, NEVER_POAM, GATING };
