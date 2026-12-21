'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn(), connect: jest.fn() }));
// Simulate migration 101: one owner stored encrypted, one legacy plaintext.
jest.mock('../../src/utils/encrypt', () => ({
  decrypt: (stored) => {
    if (stored === 'ENC(owner@example.com)') return 'owner@example.com';
    if (stored === 'ENC(broken)') throw new Error('bad tag');
    return stored;
  }
}));

const pool = require('../../src/config/database');
const assetImport = require('../../src/services/assetImportService');

const csv = (owner) => [
  'name,status,owner_email',
  `web-01,active,${owner}`
].join('\n');

describe('assetImportService owner lookup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockImplementation(async (sql) => {
      if (/FROM environments/.test(sql)) return { rows: [] };
      if (/FROM users/.test(sql)) {
        return { rows: [
          { id: 'u-enc', email: 'ENC(owner@example.com)' },
          { id: 'u-plain', email: 'Legacy@Example.com' },
          { id: 'u-bad', email: 'ENC(broken)' }
        ] };
      }
      return { rows: [] };
    });
  });

  it('matches an owner whose stored email is encrypted', async () => {
    const result = await assetImport.analyze({ orgId: 'org-1', csv: csv('Owner@example.com') });
    expect(result.ok).toBe(true);
    expect(result.rows[0]).toMatchObject({ valid: true, errors: [] });
  });

  it('still matches a legacy plaintext email, case-insensitively', async () => {
    const result = await assetImport.analyze({ orgId: 'org-1', csv: csv('legacy@example.com') });
    expect(result.rows[0].valid).toBe(true);
  });

  it('reports an unknown owner instead of failing the whole import', async () => {
    const result = await assetImport.analyze({ orgId: 'org-1', csv: csv('nobody@example.com') });
    expect(result.rows[0].valid).toBe(false);
    expect(result.rows[0].errors.join(' ')).toMatch(/not an active user/);
  });
});
