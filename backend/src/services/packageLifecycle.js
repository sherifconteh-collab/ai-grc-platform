'use strict';

/**
 * Pure helpers shared by the per-system assessment lifecycles (rmf.js and cmmc.js): request
 * parsing and move checks. No database access; each route keeps its own SQL and table names.
 */

const ACTIONS = Object.freeze(['advance', 'revert', 'reset', 'note']);

function trimStr(value, maxLen = 255) {
  if (value === null || value === undefined) return null;
  return String(value).trim().slice(0, maxLen) || null;
}

/**
 * Parse the body of a transition request.
 * @returns {{ error: string } | { target: string, action: string, notes: string|null, status: string|null }}
 */
function parseTransitionRequest(body, { targetField, phases, statuses }) {
  const target = trimStr(body && body[targetField])?.toLowerCase();
  const action = trimStr(body && body.action)?.toLowerCase() || 'advance';
  const notes = trimStr(body && body.notes, 5000);
  const status = trimStr(body && body.status)?.toLowerCase() || null;

  if (!target || !phases.includes(target)) return { error: `${targetField} must be one of: ${phases.join(', ')}` };
  if (!ACTIONS.includes(action)) return { error: `action must be one of: ${ACTIONS.join(', ')}` };
  if (status && !statuses.includes(status)) return { error: `status must be one of: ${statuses.join(', ')}` };
  return { target, action, notes, status };
}

/**
 * Check that a move is coherent for an enforced lifecycle: advance goes exactly one phase
 * forward, revert goes backward, note stays where it is, reset returns to the first phase.
 * @returns {string[]} problems; empty when the move is allowed
 */
function checkMove({ phases, from, to, action }) {
  const fromIndex = phases.indexOf(from);
  const toIndex = phases.indexOf(to);
  if (fromIndex < 0 || toIndex < 0) return ['unknown phase'];
  if (action === 'advance' && toIndex !== fromIndex + 1) return [`advance must move from ${from} to the next phase only`];
  if (action === 'revert' && toIndex >= fromIndex) return ['revert must move to an earlier phase'];
  if (action === 'note' && toIndex !== fromIndex) return ['note must stay in the current phase'];
  if (action === 'reset' && toIndex !== 0) return [`reset must return to ${phases[0]}`];
  return [];
}

module.exports = { ACTIONS, trimStr, parseTransitionRequest, checkMove };
