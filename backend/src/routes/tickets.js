// @tier: community
/**
 * Native tickets for POA&M remediation. ControlWeave owns the ticket.
 * (Ported from ControlWeaver-Pro without its ticketing-provider mirror.)
 *
 *   GET    /tickets                 list (status, type, source_type, source_id, mine, page, limit)
 *   POST   /tickets                 open a ticket, optionally for a POA&M item
 *   GET    /tickets/assignees       people a ticket for a source can be assigned to (source_type optional)
 *   GET    /tickets/:id             one ticket with its comments
 *   PATCH  /tickets/:id             title, description, priority, owner, due date, status
 *   POST   /tickets/:id/comments    add a comment
 */
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { authenticate, requireAnyPermission } = require('../middleware/auth');
const { createOrgRateLimiter } = require('../middleware/rateLimit');
const { isUuid } = require('../middleware/validate');
const { log, serializeError } = require('../utils/logger');
const auditService = require('../services/auditService');
const { createNotification } = require('../services/notificationService');
const tickets = require('../services/ticketService');

router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 600 }));
router.use(authenticate);
router.use(createOrgRateLimiter({ label: 'tickets', windowMs: 15 * 60 * 1000, max: 400 }));

const READ = tickets.READ_PERMISSION;
const WRITE = { poam: 'controls.write' };

const has = (req, permission) => {
  const permissions = (req.user && req.user.permissions) || [];
  return permissions.includes('*') || permissions.includes(permission);
};

/** Source types whose tickets this user may see (or change). Tickets with no source need any one of them. */
function allowedSources(req, table) {
  return tickets.SOURCE_TYPES.filter((s) => has(req, table[s]));
}

function canUse(req, ticket, table) {
  if (!ticket.source_type) return allowedSources(req, table).length > 0;
  return has(req, table[ticket.source_type]);
}

function fail(res, error, event) {
  if (error instanceof tickets.TicketError) return res.status(error.status).json({ success: false, error: error.message });
  log('error', event, { error: serializeError(error) });
  return res.status(500).json({ success: false, error: 'Internal server error' });
}

const needsAny = (table) => requireAnyPermission(Object.values(table));

router.get('/', needsAny(READ), async (req, res) => {
  try {
    const sources = allowedSources(req, READ);
    if (req.query.source_type && !sources.includes(req.query.source_type)) {
      return res.status(403).json({ success: false, error: 'Insufficient permissions' });
    }
    const data = await tickets.listTickets(req.user.organization_id, { ...req.query, userId: req.user.id, allowedSources: sources });
    res.json({ success: true, data });
  } catch (error) { fail(res, error, 'tickets.list_failed'); }
});

router.post('/', needsAny(WRITE), async (req, res) => {
  try {
    const body = req.body || {};
    if (body.source_type && !has(req, WRITE[body.source_type] || '')) {
      return res.status(403).json({ success: false, error: 'Insufficient permissions' });
    }
    const ticket = await tickets.createTicket(req.user.organization_id, req.user.id, body);
    await auditService.logFromRequest(req, {
      eventType: 'ticket.created', resourceType: 'ticket', resourceId: ticket.id,
      details: { ticket: ticket.ticket_ref, type: ticket.ticket_type, source_type: ticket.source_type, source_id: ticket.source_id, owner_id: ticket.owner_id }
    });
    await notifyAssignee(req, ticket);
    res.status(201).json({ success: true, data: ticket });
  } catch (error) { fail(res, error, 'tickets.create_failed'); }
});

router.get('/assignees', needsAny(WRITE), async (req, res) => {
  try {
    const sourceType = req.query.source_type || null;
    if (sourceType && !tickets.SOURCE_TYPES.includes(sourceType)) return res.status(400).json({ success: false, error: 'Invalid source_type' });
    if (sourceType && !has(req, WRITE[sourceType])) return res.status(403).json({ success: false, error: 'Insufficient permissions' });
    res.json({ success: true, data: await tickets.assignableUsers(req.user.organization_id, sourceType) });
  } catch (error) { fail(res, error, 'tickets.assignees_failed'); }
});

/** Tell a new assignee, unless they assigned it to themselves. A failed notification never fails the request. */
async function notifyAssignee(req, ticket) {
  if (!ticket.owner_id || ticket.owner_id === req.user.id) return;
  try {
    await createNotification(req.user.organization_id, ticket.owner_id, 'ticket_assigned',
      `${ticket.ticket_ref} was assigned to you`, ticket.title, `/dashboard/tickets?ticket=${ticket.id}`);
  } catch (error) { log('warn', 'tickets.notify_failed', { error: serializeError(error) }); }
}

router.get('/:id', needsAny(READ), async (req, res) => {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ success: false, error: 'Invalid id' });
    const ticket = await tickets.getTicket(req.user.organization_id, req.params.id);
    // A ticket outside the user's permissions reads as not found, the same as another organization's.
    if (!ticket || !canUse(req, ticket, READ)) return res.status(404).json({ success: false, error: 'Ticket not found' });
    res.json({ success: true, data: ticket });
  } catch (error) { fail(res, error, 'tickets.get_failed'); }
});

async function writable(req, res) {
  if (!isUuid(req.params.id)) { res.status(400).json({ success: false, error: 'Invalid id' }); return null; }
  const ticket = await tickets.getTicket(req.user.organization_id, req.params.id);
  if (!ticket || !canUse(req, ticket, READ)) { res.status(404).json({ success: false, error: 'Ticket not found' }); return null; }
  if (!canUse(req, ticket, WRITE)) { res.status(403).json({ success: false, error: 'Insufficient permissions' }); return null; }
  return ticket;
}

router.patch('/:id', needsAny(WRITE), async (req, res) => {
  try {
    if (!(await writable(req, res))) return;
    const { before, after } = await tickets.updateTicket(req.user.organization_id, req.params.id, req.body || {});
    await auditService.logFromRequest(req, {
      eventType: 'ticket.updated', resourceType: 'ticket', resourceId: req.params.id,
      details: { ticket: after.ticket_ref, status_from: before.status, status_to: after.status, owner_from: before.owner_id, owner_to: after.owner_id }
    });
    if (after.owner_id !== before.owner_id) await notifyAssignee(req, after);
    res.json({ success: true, data: after });
  } catch (error) { fail(res, error, 'tickets.update_failed'); }
});

router.post('/:id/comments', needsAny(WRITE), async (req, res) => {
  try {
    if (!(await writable(req, res))) return;
    const comment = await tickets.addComment(req.user.organization_id, req.params.id, req.user.id, (req.body || {}).body);
    res.status(201).json({ success: true, data: comment });
  } catch (error) { fail(res, error, 'tickets.comment_failed'); }
});

module.exports = router;
