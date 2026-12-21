'use strict';

process.env.NODE_ENV = 'test';

const ORG = '0000000a-0000-4000-8000-00000000000a';
const TICKET = 'bbbbbbbb-0000-4000-8000-000000000001';
const POAM = 'eeeeeeee-0000-4000-8000-000000000001';

const mockClient = { query: jest.fn(), release: jest.fn() };
jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
jest.mock('../../src/services/accessGovernanceService', () => ({ getUserEntitlements: jest.fn() }));

const pool = require('../../src/config/database');
const governance = require('../../src/services/accessGovernanceService');
const tickets = require('../../src/services/ticketService');

const row = (over = {}) => ({ id: TICKET, organization_id: ORG, ticket_number: 7, ticket_type: 'remediation', title: 'Patch', description: 'd',
  status: 'open', priority: 'high', due_date: null, ...over });

beforeEach(() => {
  jest.resetAllMocks();
  pool.connect.mockResolvedValue(mockClient);
  mockClient.query.mockResolvedValue({ rows: [{ ok: true }] });
});

describe('present', () => {
  it('adds a per-organization reference', () => {
    expect(tickets.present(row()).ticket_ref).toBe('TKT-7');
  });
});

describe('createTicket validation', () => {
  it('rejects bad input before touching the database rows', async () => {
    mockClient.query.mockResolvedValue({ rows: [] });
    await expect(tickets.createTicket(ORG, null, { title: '  ' })).rejects.toMatchObject({ status: 400 });
    await expect(tickets.createTicket(ORG, null, { title: 'x', ticket_type: 'bogus' })).rejects.toMatchObject({ status: 400 });
    await expect(tickets.createTicket(ORG, null, { title: 'x', priority: 'urgent' })).rejects.toMatchObject({ status: 400 });
    await expect(tickets.createTicket(ORG, null, { title: 'x', source_type: 'poam', source_id: 5 })).rejects.toMatchObject({ status: 400 });
    await expect(tickets.createTicket(ORG, null, { title: 'x', due_date: 'tomorrow' })).rejects.toMatchObject({ status: 400 });
  });

  it('refuses source types this edition does not have', async () => {
    await expect(tickets.createTicket(ORG, null, { title: 'x', source_type: 'erp_case', source_id: POAM })).rejects.toMatchObject({ status: 400 });
  });

  it('fills a POA&M ticket from the item, scoped to the organization', async () => {
    mockClient.query.mockImplementation(async (sql) => {
      const q = String(sql);
      if (/FROM poam_items/.test(q)) return { rows: [{ title: 'Rotate keys', description: 'Old keys', priority: 'high', due_date: null }] };
      if (/MAX\(ticket_number\)/.test(q)) return { rows: [{ n: 3 }] };
      if (/INSERT INTO tickets/.test(q)) return { rows: [row({ ticket_number: 3, title: 'Rotate keys', source_type: 'poam', source_id: POAM })] };
      return { rows: [] };
    });
    const ticket = await tickets.createTicket(ORG, 'user-1', { source_type: 'poam', source_id: POAM });
    expect(ticket.ticket_ref).toBe('TKT-3');
    const lookup = mockClient.query.mock.calls.find(([sql]) => /FROM poam_items/.test(String(sql)));
    expect(lookup[1]).toEqual([POAM, ORG]);
    const insert = mockClient.query.mock.calls.find(([sql]) => /INSERT INTO tickets/.test(String(sql)));
    expect(insert[1]).toEqual(expect.arrayContaining(['remediation', 'Rotate keys', 'poam', POAM]));
  });

  it('reports a second open ticket for the same item as a conflict', async () => {
    mockClient.query.mockImplementation(async (sql) => {
      const q = String(sql);
      if (/FROM poam_items/.test(q)) return { rows: [{ title: 'Rotate keys', description: null, priority: 'high', due_date: null }] };
      if (/MAX\(ticket_number\)/.test(q)) return { rows: [{ n: 4 }] };
      if (/INSERT INTO tickets/.test(q)) throw Object.assign(new Error('duplicate'), { code: '23505' });
      return { rows: [] };
    });
    await expect(tickets.createTicket(ORG, 'user-1', { source_type: 'poam', source_id: POAM })).rejects.toMatchObject({ status: 409 });
  });
});

describe('updateTicket', () => {
  it('refuses to change a closed ticket', async () => {
    mockClient.query.mockImplementation(async (sql) => ({ rows: /SELECT \* FROM tickets/.test(String(sql)) ? [row({ status: 'closed' })] : [] }));
    await expect(tickets.updateTicket(ORG, TICKET, { title: 'x' })).rejects.toMatchObject({ status: 409 });
  });

  it('stamps resolved_at when a ticket is resolved', async () => {
    mockClient.query.mockImplementation(async (sql) => {
      const q = String(sql);
      if (/SELECT \* FROM tickets/.test(q)) return { rows: [row()] };
      if (/UPDATE tickets SET/.test(q)) return { rows: [row({ status: 'resolved' })] };
      return { rows: [] };
    });
    await tickets.updateTicket(ORG, TICKET, { status: 'resolved' });
    const update = mockClient.query.mock.calls.find(([sql]) => /UPDATE tickets SET/.test(String(sql)));
    expect(update[0]).toMatch(/resolved_at = NOW\(\)/);
  });
});

describe('assignment', () => {
  const person = (id, permissions, over = {}) => ({ id, is_active: true, first_name: id, last_name: 'User', email: null, permissions, ...over });

  it('lists only active people who can read POA&M tickets, by name', async () => {
    governance.getUserEntitlements.mockResolvedValue([
      person('Zed', ['controls.read']), person('Bob', ['*']),
      person('Cy', ['controls.read'], { is_active: false }), person('Di', ['users.read'])
    ]);
    expect((await tickets.assignableUsers(ORG, 'poam')).map((u) => u.name)).toEqual(['Bob User', 'Zed User']);
    expect(JSON.stringify(await tickets.assignableUsers(ORG, 'poam'))).not.toMatch(/email/);
  });

  it('refuses an owner who could not open the ticket', async () => {
    governance.getUserEntitlements.mockResolvedValue([person('u-other', ['users.read'])]);
    mockClient.query.mockImplementation(async (sql) => (/FOR UPDATE/.test(String(sql))
      ? { rows: [{ id: TICKET, status: 'open', source_type: 'poam' }] }
      : /FROM users/.test(String(sql)) ? { rows: [{ '?column?': 1 }] } : { rows: [] }));
    await expect(tickets.updateTicket(ORG, TICKET, { owner_id: 'u-other' })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/access/) });
  });
});
