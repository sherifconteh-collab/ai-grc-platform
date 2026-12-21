'use strict';

/**
 * Native tickets.
 *
 * A ticket lives in ControlWeave and is authoritative for its own status. It
 * can stand alone or track remediation of one POA&M item (one open ticket per
 * item). Ported from ControlWeaver-Pro without its ticketing-provider mirror,
 * which depends on connectors this edition does not ship.
 */

const pool = require('../config/database');
const { decrypt } = require('../utils/encrypt');

const TYPES = Object.freeze(['change', 'request', 'remediation']);
const STATUSES = Object.freeze(['open', 'in_progress', 'resolved', 'closed']);
const PRIORITIES = Object.freeze(['low', 'medium', 'high', 'critical']);
const SOURCE_TYPES = Object.freeze(['poam']);
const MAX_LIMIT = 200;
// What a person needs to read a ticket for each source; a ticket with no source needs any of them.
const READ_PERMISSION = Object.freeze({ poam: 'controls.read' });

class TicketError extends Error {
  constructor(status, message) { super(message); this.name = 'TicketError'; this.status = status; }
}

/** A person's display name: first and last name, else the decrypted email (stored encrypted at rest). */
function personName(first, last, email) {
  const name = [first, last].filter(Boolean).join(' ').trim();
  if (name) return name;
  try { return decrypt(email) || null; } catch { return null; }
}

function present(row) {
  if (!row) return row;
  const { owner_first_name: ownerFirst, owner_last_name: ownerLast, owner_email: ownerEmail, ...rest } = row;
  return {
    ...rest,
    owner_name: ownerFirst !== undefined || ownerEmail !== undefined ? personName(ownerFirst, ownerLast, ownerEmail) : undefined,
    ticket_ref: `TKT-${row.ticket_number}`
  };
}

/** Active users of the organization who can read a ticket for this source (or any source when none is given). */
async function assignableUsers(organizationId, sourceType) {
  const needed = sourceType ? [READ_PERMISSION[sourceType]] : Object.values(READ_PERMISSION);
  const users = await require('./accessGovernanceService').getUserEntitlements(organizationId);
  return users
    .filter((u) => u.is_active && (u.permissions.includes('*') || needed.some((p) => u.permissions.includes(p))))
    .map((u) => ({ id: u.id, name: personName(u.first_name, u.last_name, u.email) || 'Unnamed user' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The owner must be an active user in the organization who can open the ticket, or they could never see it. */
async function ensureAssignable(client, organizationId, userId, sourceType) {
  if (!userId) return;
  const { rows } = await client.query(
    'SELECT 1 FROM users WHERE id = $1 AND organization_id = $2 AND is_active = true', [userId, organizationId]
  );
  if (!rows.length) throw new TicketError(400, 'Owner must be an active user in this organization');
  const allowed = await assignableUsers(organizationId, sourceType);
  if (!allowed.some((u) => u.id === userId)) throw new TicketError(400, 'That user does not have access to this kind of ticket');
}

/** Resolve the source record's defaults, and prove it belongs to the organization. */
async function sourceDefaults(client, organizationId, sourceType, sourceId) {
  if (sourceType === 'poam') {
    const { rows: [p] } = await client.query(
      'SELECT title, description, priority, due_date FROM poam_items WHERE id = $1 AND organization_id = $2',
      [sourceId, organizationId]
    );
    if (!p) throw new TicketError(404, 'POA&M item not found');
    return { ticket_type: 'remediation', title: p.title, description: p.description, priority: PRIORITIES.includes(p.priority) ? p.priority : 'medium', due_date: p.due_date };
  }
  throw new TicketError(400, 'Invalid source');
}

/** Next number for the organization; the caller holds the transaction. */
async function nextNumber(client, organizationId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ticket-number:${organizationId}`]);
  const { rows: [r] } = await client.query('SELECT COALESCE(MAX(ticket_number), 0) + 1 AS n FROM tickets WHERE organization_id = $1', [organizationId]);
  return Number(r.n);
}

async function insertTicket(client, organizationId, userId, v) {
  const number = await nextNumber(client, organizationId);
  const { rows: [row] } = await client.query(
    `INSERT INTO tickets (organization_id, ticket_number, ticket_type, title, description, priority, owner_id, due_date, source_type, source_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [organizationId, number, v.ticket_type, v.title, v.description || null, v.priority, v.owner_id || null, v.due_date || null,
      v.source_type || null, v.source_id || null, userId || null]
  );
  return row;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\0/g, '').trim().slice(0, max) : '';
}

function validDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))) throw new TicketError(400, 'due_date must be a date');
  return value.slice(0, 10);
}

/** Validate and insert one ticket with a caller-held transaction (no BEGIN/COMMIT here). */
async function createTicketWith(client, organizationId, userId, input) {
  const body = input || {};
  const merged = { ...body };
  const hasSource = body.source_type !== undefined && body.source_type !== null;
  if (hasSource && (!SOURCE_TYPES.includes(body.source_type) || typeof body.source_id !== 'string')) throw new TicketError(400, 'Invalid source');
  if (hasSource) {
      const defaults = await sourceDefaults(client, organizationId, body.source_type, body.source_id);
      for (const [k, v] of Object.entries(defaults)) if (merged[k] === undefined || merged[k] === null || merged[k] === '') merged[k] = v;
    }
  const title = cleanText(merged.title, 300);
  if (!title) throw new TicketError(400, 'Title is required');
  const ticketType = merged.ticket_type || 'request';
  const priority = merged.priority || 'medium';
  if (!TYPES.includes(ticketType)) throw new TicketError(400, 'Invalid ticket type');
  if (!PRIORITIES.includes(priority)) throw new TicketError(400, 'Invalid priority');
  await ensureAssignable(client, organizationId, merged.owner_id, merged.source_type || null);
  const row = await insertTicket(client, organizationId, userId, {
    ...merged, title, ticket_type: ticketType, priority, description: cleanText(merged.description, 10000), due_date: validDate(merged.due_date)
  });
  return present(row);
}

async function createTicket(organizationId, userId, input) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ticket = await createTicketWith(client, organizationId, userId, input);
    await client.query('COMMIT');
    return ticket;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error && error.code === '23505') throw new TicketError(409, 'An open ticket already exists for this record');
    if (error && error.code === '22P02') throw new TicketError(400, 'Invalid id');
    throw error;
  } finally {
    client.release();
  }
}

function paging(query) {
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(query.limit, 10) || 50));
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  return { limit, offset: (page - 1) * limit, page };
}

async function listTickets(organizationId, query) {
  const where = ['t.organization_id = $1'];
  const params = [organizationId];
  const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  if (STATUSES.includes(query.status)) add('t.status = ?', query.status);
  else if (query.status === 'active') where.push("t.status <> 'closed'");
  if (TYPES.includes(query.type)) add('t.ticket_type = ?', query.type);
  if (SOURCE_TYPES.includes(query.source_type)) add('t.source_type = ?', query.source_type);
  if (typeof query.source_id === 'string' && /^[0-9a-f-]{36}$/i.test(query.source_id)) add('t.source_id = ?', query.source_id);
  if (String(query.mine).toLowerCase() === 'true' && query.userId) add('t.owner_id = ?', query.userId);
  if (String(query.unassigned).toLowerCase() === 'true') where.push('t.owner_id IS NULL');
  // Tickets for a source the caller may not read stay hidden; tickets with no source are open to any ticket reader.
  if (Array.isArray(query.allowedSources)) add('(t.source_type IS NULL OR t.source_type = ANY(?::text[]))', query.allowedSources);
  const { limit, offset, page } = paging(query);
  const { rows } = await pool.query(
    `SELECT t.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email, COUNT(*) OVER()::int AS total
       FROM tickets t LEFT JOIN users u ON u.id = t.owner_id AND u.organization_id = t.organization_id
      WHERE ${where.join(' AND ')}
      ORDER BY (t.status = 'closed'), t.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  return { items: rows.map(({ total, ...r }) => present(r)), pagination: { page, limit, total: rows[0] ? rows[0].total : 0 } };
}

async function getTicket(organizationId, id) {
  const { rows: [row] } = await pool.query(
    `SELECT t.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email FROM tickets t LEFT JOIN users u ON u.id = t.owner_id AND u.organization_id = t.organization_id
      WHERE t.id = $1 AND t.organization_id = $2`, [id, organizationId]);
  if (!row) return null;
  const { rows: comments } = await pool.query(
    `SELECT c.id, c.body, c.created_at, c.author_id, u.first_name, u.last_name, u.email AS author_email FROM ticket_comments c
       LEFT JOIN users u ON u.id = c.author_id AND u.organization_id = c.organization_id
      WHERE c.ticket_id = $1 AND c.organization_id = $2 ORDER BY c.created_at LIMIT 500`, [id, organizationId]);
  return { ...present(row), comments: comments.map(({ first_name: f, last_name: l, author_email: e, ...c }) => ({ ...c, author_name: personName(f, l, e) })) };
}

async function updateTicket(organizationId, id, patch) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [current] } = await client.query('SELECT * FROM tickets WHERE id = $1 AND organization_id = $2 FOR UPDATE', [id, organizationId]);
    if (!current) throw new TicketError(404, 'Ticket not found');
    if (current.status === 'closed') throw new TicketError(409, 'A closed ticket cannot be changed');
    const sets = [];
    const params = [id, organizationId];
    const set = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
    if (patch.title !== undefined) { const t = cleanText(patch.title, 300); if (!t) throw new TicketError(400, 'Title is required'); set('title', t); }
    if (patch.description !== undefined) set('description', cleanText(patch.description, 10000) || null);
    if (patch.priority !== undefined) { if (!PRIORITIES.includes(patch.priority)) throw new TicketError(400, 'Invalid priority'); set('priority', patch.priority); }
    if (patch.due_date !== undefined) set('due_date', validDate(patch.due_date));
    if (patch.owner_id !== undefined) { await ensureAssignable(client, organizationId, patch.owner_id, current.source_type); set('owner_id', patch.owner_id || null); }
    if (patch.status !== undefined && patch.status !== current.status) {
      if (!STATUSES.includes(patch.status)) throw new TicketError(400, 'Invalid status');
      set('status', patch.status);
      sets.push(patch.status === 'resolved' ? 'resolved_at = NOW()' : patch.status === 'closed' ? 'closed_at = NOW()' : 'resolved_at = NULL');
    }
    if (!sets.length) { await client.query('ROLLBACK'); return { before: current, after: present(current) }; }
    const { rows: [row] } = await client.query(`UPDATE tickets SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 AND organization_id = $2 RETURNING *`, params);
    await client.query('COMMIT');
    return { before: current, after: present(row) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error && error.code === '22P02') throw new TicketError(400, 'Invalid value');
    throw error;
  } finally {
    client.release();
  }
}

async function addComment(organizationId, ticketId, userId, body) {
  const text = cleanText(body, 5000);
  if (!text) throw new TicketError(400, 'Comment is required');
  const { rows: [row] } = await pool.query(
    `INSERT INTO ticket_comments (organization_id, ticket_id, author_id, body)
     SELECT $1, t.id, $3, $4 FROM tickets t WHERE t.id = $2 AND t.organization_id = $1 RETURNING id, body, created_at, author_id`,
    [organizationId, ticketId, userId, text]);
  if (!row) throw new TicketError(404, 'Ticket not found');
  await pool.query('UPDATE tickets SET updated_at = NOW() WHERE id = $1 AND organization_id = $2', [ticketId, organizationId]);
  return row;
}

module.exports = {
  TYPES, STATUSES, PRIORITIES, SOURCE_TYPES, READ_PERMISSION, TicketError, assignableUsers, present, createTicketWith,
  createTicket, listTickets, getTicket, updateTicket, addComment
};
