'use strict';

// Standard CMMC 2.0 domain abbreviations, one per SP 800-171 family (3.x).
// Matches the abbreviations already used in the hand-picked subset this
// importer replaces (AC.L2-3.1.1, CA.L2-3.12.1, etc).
const DOMAIN_PREFIX = {
  '3.1': 'AC', '3.2': 'AT', '3.3': 'AU', '3.4': 'CM', '3.5': 'IA',
  '3.6': 'IR', '3.7': 'MA', '3.8': 'MP', '3.9': 'PS', '3.10': 'PE',
  '3.11': 'RA', '3.12': 'CA', '3.13': 'SC', '3.14': 'SI'
};

function familyOf(requirementId) {
  const parts = requirementId.split('.');
  if (parts.length < 2) {
    throw new Error(`Requirement id "${requirementId}" does not follow the expected "x.y.z" format`);
  }
  return `${parts[0]}.${parts[1]}`;
}

// The FATHOM5 source catalog has at least one control id with stray
// whitespace (" 3.2.1 ") from its CSV-to-OSCAL conversion -- trim
// defensively rather than let it silently fail domain-prefix lookup.
function cmmcId(requirementId) {
  if (typeof requirementId !== 'string' || !requirementId.trim()) {
    throw new Error(`Invalid or missing requirement id: ${requirementId}`);
  }
  const trimmedId = requirementId.trim();
  const family = familyOf(trimmedId);
  const prefix = DOMAIN_PREFIX[family];
  if (!prefix) throw new Error(`No CMMC domain prefix mapped for family ${family} (requirement ${trimmedId})`);
  return `${prefix}.L2-${trimmedId}`;
}

module.exports = { DOMAIN_PREFIX, familyOf, cmmcId };
