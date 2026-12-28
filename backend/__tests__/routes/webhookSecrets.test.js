'use strict';

const crypto = require('crypto');

process.env.ENCRYPTION_KEY = 'ab'.repeat(32);

const users = { admin: { id: 'u1', organization_id: 'org1', permissions: ['settings.manage'] } };

jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../src/middleware/auth', () => require('./_httpHarness').mockAuthModule(users));
jest.mock('../../src/utils/netGuard', () => ({
  safeFetch: jest.fn(),
  isPrivateAddress: () => false
}));

const pool = require('../../src/config/database');
const { safeFetch } = require('../../src/utils/netGuard');
const { encrypt, decrypt, isEncrypted } = require('../../src/utils/encrypt');
const { processPendingWebhookDeliveries } = require('../../src/services/webhookService');
const { backfillWebhookSecrets } = require('../../scripts/backfill-webhook-secrets');
const { startApp } = require('./_httpHarness');

const SECRET = 'whsec_test_value';

describe('webhook signing secrets', () => {
  let app;

  beforeAll(async () => { app = await startApp(require('../../src/routes/webhooks')); });
  afterAll(async () => { await app.close(); });
  beforeEach(() => {
    pool.query.mockReset();
    safeFetch.mockReset();
    safeFetch.mockResolvedValue({ ok: true, status: 200, text: async () => 'ok' });
  });

  // Returns only the columns the statement asks for, as Postgres would.
  const answerWithSelectedColumns = () => pool.query.mockImplementation(async (sql, params) => {
    const columns = (sql.match(/(?:RETURNING|SELECT)\s+([\s\S]*?)(?:\s+FROM|$)/) || [])[1] || '';
    const row = { id: 'w1', name: 'hook', signing_secret: params[3] };
    return { rows: [Object.fromEntries(Object.entries(row).filter(([k]) => columns.includes(k) || columns.includes('*')))] };
  });

  test.each([
    ['POST', '/', 3, { name: 'hook', target_url: 'https://example.com/h', signing_secret: SECRET }],
    ['PATCH', '/w1', 4, { signing_secret: SECRET }]
  ])('%s stores the secret encrypted and does not return it', async (method, path, index, body) => {
    answerWithSelectedColumns();
    const response = await app.call(method, path, { as: 'admin', body });
    const stored = pool.query.mock.calls[0][1][index];
    expect(isEncrypted(stored)).toBe(true);
    expect(decrypt(stored)).toBe(SECRET);
    expect(response.status).toBeLessThan(300);
    expect(response.text).not.toContain('signing_secret');
    expect(response.text).not.toContain('ciphertext');
  });

  test('PATCH without a secret keeps the stored one', async () => {
    answerWithSelectedColumns();
    await app.call('PATCH', '/w1', { as: 'admin', body: { name: 'renamed' } });
    expect(pool.query.mock.calls[0][1][4]).toBeNull();
  });

  test('GET does not select the secret', async () => {
    answerWithSelectedColumns();
    pool.query.mockResolvedValueOnce({ rows: [] });
    await app.call('GET', '/', { as: 'admin' });
    expect(pool.query.mock.calls[0][0]).not.toContain('signing_secret');
  });

  test('a non-string secret is rejected', async () => {
    const response = await app.call('PATCH', '/w1', { as: 'admin', body: { signing_secret: { a: 1 } } });
    expect(response.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });

  const delivery = (signing_secret, id = 'd1') => ({
    id, organization_id: 'org1', event_type: 'e', payload: {}, attempt_count: 0,
    target_url: 'https://example.com/h', signing_secret
  });

  test.each([
    ['encrypted', () => encrypt(SECRET)],
    ['legacy plaintext', () => SECRET],
    // Parses as JSON null; must still be treated as a plaintext secret.
    ['legacy "null"', () => 'null', 'null']
  ])('delivery with an %s secret is signed with the plaintext', async (_label, stored, secret = SECRET) => {
    pool.query.mockResolvedValue({ rows: [] });
    pool.query.mockResolvedValueOnce({ rows: [delivery(stored())] });
    await processPendingWebhookDeliveries();
    const { headers, body } = safeFetch.mock.calls[0][1];
    for (const alg of ['sha256', 'sha384']) {
      expect(headers[`X-GRC-Signature-${alg.toUpperCase()}`])
        .toBe(crypto.createHmac(alg, secret).update(body).digest('hex'));
    }
  });

  test('an undecryptable secret fails that delivery only and is never sent', async () => {
    const tampered = JSON.stringify({ ...JSON.parse(encrypt(SECRET)), tag: Buffer.alloc(16).toString('base64') });
    pool.query.mockResolvedValue({ rows: [] });
    pool.query.mockResolvedValueOnce({ rows: [delivery(tampered), delivery(encrypt(SECRET), 'd2')] });
    const result = await processPendingWebhookDeliveries();
    expect(result).toMatchObject({ delivered: 1, failed: 1 });
    expect(safeFetch).toHaveBeenCalledTimes(1);
    expect(safeFetch.mock.calls[0][1].headers['X-GRC-Delivery-ID']).toBe('d2');
  });

  describe('backfill', () => {
    const fakeDb = (rows) => ({
      query: jest.fn(async (sql) => (sql.startsWith('SELECT') ? { rows } : { rowCount: 1 }))
    });

    test('encrypts only plaintext rows', async () => {
      const db = fakeDb([{ id: 'a', signing_secret: SECRET }, { id: 'b', signing_secret: encrypt(SECRET) }]);
      await expect(backfillWebhookSecrets(db)).resolves.toMatchObject({ plaintext: 1, encrypted: 1 });
      expect(db.query).toHaveBeenCalledTimes(2);
      const [id, previous, next] = db.query.mock.calls[1][1];
      expect([id, previous, decrypt(next)]).toEqual(['a', SECRET, SECRET]);
    });

    test('dry run writes nothing', async () => {
      const db = fakeDb([{ id: 'a', signing_secret: SECRET }]);
      await backfillWebhookSecrets(db, { dryRun: true });
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    test('aborts before writing if the key does not match existing rows', async () => {
      const foreign = JSON.stringify({ ...JSON.parse(encrypt(SECRET)), tag: Buffer.alloc(16).toString('base64') });
      const db = fakeDb([{ id: 'a', signing_secret: SECRET }, { id: 'b', signing_secret: foreign }]);
      await expect(backfillWebhookSecrets(db)).rejects.toThrow('nothing was changed');
      expect(db.query).toHaveBeenCalledTimes(1);
    });
  });
});
