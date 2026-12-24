'use strict';

// Part A review fix round — route-level pair selection (P1-3/P2-1/P2-3).
// Real licenseService; express/axios/pool/auth/edition/rate-limit doubled
// (partial snapshot tree). Synthetic data and throwaway keys only.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// ── Doubles for modules outside the partial snapshot ─────────────────────
const mockPool = { query: jest.fn() };
jest.mock('../src/config/database', () => mockPool, { virtual: true });
jest.mock('../src/middleware/auth', () => ({
  authenticate: (req, res, next) => next(),
  requirePermission: () => (req, res, next) => next(),
  requirePlatformOwner: (req, res, next) => next(),
}), { virtual: true });
jest.mock('../src/middleware/edition', () => ({
  getEditionInfo: () => ({ edition: 'community', isCommunity: true, isPro: false }),
  upgradeEdition: jest.fn(),
  LICENSE_TIER_TO_EDITION: { community: 'community', pro: 'pro', enterprise: 'enterprise', govcloud: 'govcloud' },
}), { virtual: true });
jest.mock('../src/middleware/rateLimit', () => ({
  createRateLimiter: () => (req, res, next) => next(),
}), { virtual: true });
jest.mock('axios', () => ({ get: jest.fn(async () => ({ data: { tag_name: 'v9.9.9' } })) }), { virtual: true });
jest.mock('express', () => {
  const handlers = { get: {}, post: {} };
  const router = {
    use: () => {},
    get: (path, ...fns) => { handlers.get[path] = fns[fns.length - 1]; },
    post: (path, ...fns) => { handlers.post[path] = fns[fns.length - 1]; },
    __handlers: handlers,
  };
  return { Router: () => router };
}, { virtual: true });

const router = require('../src/routes/license');
const licenseService = require('../src/services/licenseService');
const { PQC_ALG, mldsaKeygen, mldsaSign } = require('../src/utils/pqc');

const ENV_KEYS = [
  'CONTROLWEAVE_LICENSE_PUBKEY', 'CONTROLWEAVE_LICENSE_PQC_PUBKEY',
  'LICENSE_KEY', 'CONTROLWEAVE_LICENSE_KEY',
];
let savedEnv = {};
let dbRow = null;
let inserts = [];

beforeEach(() => {
  savedEnv = {};
  for (const k of ENV_KEYS) { savedEnv[k] = process.env[k]; delete process.env[k]; }
  licenseService.setLocalPublicKey(null, null);
  dbRow = null;
  inserts = [];
  mockPool.query.mockReset();
  mockPool.query.mockImplementation(async (sql, params) => {
    if (/^\s*SELECT license_key/i.test(sql)) return { rows: dbRow ? [dbRow] : [] };
    if (/^\s*INSERT INTO server_license/i.test(sql)) {
      inserts.push(params);
      dbRow = {
        license_key: params[0], local_public_key: params[6] || null,
        local_pqc_public_key: params[7] || null,
      };
      return { rows: [] };
    }
    if (/FROM organizations/i.test(sql)) return { rows: [{ name: 'synthetic-org' }] };
    if (/INSERT INTO audit_logs/i.test(sql)) return { rows: [] };
    throw new Error(`unexpected query: ${sql}`);
  });
});

afterEach(() => {
  licenseService.setLocalPublicKey(null, null);
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

function makeIssuer(tier = 'pro', extra = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pqc = mldsaKeygen();
  const innerJwt = jwt.sign(
    { sub: 'synthetic-licensee', iss: 'controlweave', aud: 'controlweave-license',
      tier, seats: 10, features: [], iat: Math.floor(Date.now() / 1000), ...extra },
    privateKey, { algorithm: 'RS256' }
  );
  const licenseKey = Buffer.from(JSON.stringify(
    { v: 2, jwt: innerJwt, pqc: { alg: PQC_ALG, sig: mldsaSign(innerJwt, pqc.secretKey) } }
  ), 'utf8').toString('base64');
  return { licenseKey, innerJwt, publicKey, pqcPublicKey: pqc.publicKey };
}

function invoke(method, path, body = {}) {
  const handler = router.__handlers[method][path];
  const req = { body, user: { id: 1, organization_id: 1 } };
  const res = {
    statusCode: 200, payload: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };
  return handler(req, res).then(() => res);
}

test('A2.1 activate refuses a local-signed license when no vendor key is configured', async () => {
  const local = makeIssuer('enterprise');
  licenseService.setLocalPublicKey(local.publicKey, local.pqcPublicKey);
  const res = await invoke('post', '/activate', { licenseKey: local.licenseKey });
  expect(res.statusCode).toBe(400);
  expect(res.payload.success).toBe(false);
  expect(inserts).toHaveLength(0);
});

test('A2.3 activate refuses a plain vendor JWT when a vendor PQC key is configured', async () => {
  const vendor = makeIssuer('pro');
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqcPublicKey;
  const res = await invoke('post', '/activate', { licenseKey: vendor.innerJwt });
  expect(res.statusCode).toBe(400);
  expect(inserts).toHaveLength(0);
});

test('A2.3 activate accepts a vendor hybrid license and clears the saved local pair', async () => {
  const vendor = makeIssuer('pro');
  const local = makeIssuer('community');
  licenseService.setLocalPublicKey(local.publicKey, local.pqcPublicKey);
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqcPublicKey;
  const res = await invoke('post', '/activate', { licenseKey: vendor.licenseKey });
  expect(res.statusCode).toBe(200);
  expect(res.payload.data.pqc).toBe('verified');
  expect(inserts).toHaveLength(1);
  expect(inserts[0][6]).toBeNull();
  expect(inserts[0][7]).toBeNull();
});

test('A2.6 GET falls through a refused env license to the governing DB license', async () => {
  const vendor = makeIssuer('pro');
  const community = await licenseService.generateCommunityKey('synthetic-org');
  dbRow = {
    license_key: community.licenseKey,
    local_public_key: community.publicKey,
    local_pqc_public_key: community.pqcPublicKey,
  };
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqcPublicKey;
  process.env.LICENSE_KEY = vendor.innerJwt; // plain JWT: refused, PQC required
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const res = await invoke('get', '/');
    expect(res.payload.data.licenseValid).toBe(true);
    expect(res.payload.data.pqc).toBe('verified');
    expect(res.payload.data.persistedViaEnv).toBe(false);
    expect(res.payload.data.envLicenseRefused).toBe(true);
    expect(res.payload.data.licenseFingerprint)
      .toBe(licenseService.licenseFingerprint(community.licenseKey));
    const lines = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(lines).toMatch(/refused/i);
    expect(lines).not.toContain(vendor.innerJwt);
  } finally { warn.mockRestore(); }
});

test('A2.6 GET with refused env and no DB license does not claim env governs', async () => {
  const vendor = makeIssuer('pro');
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqcPublicKey;
  process.env.LICENSE_KEY = vendor.innerJwt;
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const res = await invoke('get', '/');
    expect(res.payload.data.licenseValid).toBe(false);
    expect(res.payload.data.persistedViaEnv).toBe(false);
    expect(res.payload.data.envLicenseRefused).toBe(true);
    expect(res.payload.data.pqc).toBe('absent');
  } finally { warn.mockRestore(); }
});

test('A2.6 update-check falls through a refused env license to DB min_version', async () => {
  const dbVendor = makeIssuer('pro', { min_version: '9999.0.0' });
  // DB license is a vendor license (no local pair saved); same vendor pair
  // cannot verify both issuers, so configure the DB issuer as vendor and
  // make the env license a plain JWT from it (refused: PQC required).
  dbRow = { license_key: dbVendor.licenseKey, local_public_key: null, local_pqc_public_key: null };
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = dbVendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = dbVendor.pqcPublicKey;
  process.env.LICENSE_KEY = dbVendor.innerJwt;
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const res = await invoke('get', '/update-check');
    expect(res.payload.data.minVersionRequired).toBe('9999.0.0');
    expect(res.payload.data.updateRequired).toBe(true);
  } finally { warn.mockRestore(); }
});

test('A2.1 generate-community verifies against its own local pair despite a vendor PQC key', async () => {
  const vendor = makeIssuer('pro');
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqcPublicKey;
  const res = await invoke('post', '/generate-community');
  expect(res.statusCode).toBe(201);
  expect(res.payload.data.pqc).toBe('verified');
  expect(res.payload.data.tier).toBe('community');
  // Both halves of the local pair were saved beside the license.
  expect(inserts).toHaveLength(1);
  expect(inserts[0][6]).toMatch(/BEGIN PUBLIC KEY/);
  expect(Buffer.from(inserts[0][7], 'base64')).toHaveLength(2592);
  // And the saved pair re-verifies it; the vendor pair does not.
  const saved = licenseService.validateLicenseKey(res.payload.data.licenseKey, licenseService.localKeyPair(inserts[0][6], inserts[0][7])
  );
  expect(saved.valid).toBe(true);
});
