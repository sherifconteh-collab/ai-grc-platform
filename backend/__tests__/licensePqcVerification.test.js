'use strict';

// Part A — hybrid license signing (RSA-3072 + ML-DSA-87).
// Synthetic data and throwaway keys only; no real signing keys.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { PQC_ALG, mldsaKeygen, mldsaSign, mldsaVerify } = require('../src/utils/pqc');
const licenseService = require('../src/services/licenseService');

const ENV_KEYS = [
  'CONTROLWEAVE_LICENSE_PUBKEY',
  'CONTROLWEAVE_LICENSE_PQC_PUBKEY',
  'LICENSE_KEY',
  'CONTROLWEAVE_LICENSE_KEY',
];
let savedEnv = {};

function clearLicenseEnv() {
  for (const k of ENV_KEYS) delete process.env[k];
  licenseService.setLocalPublicKey(null, null);
}

beforeEach(() => {
  savedEnv = {};
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  clearLicenseEnv();
});

afterEach(() => {
  clearLicenseEnv();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

// Throwaway vendor key pair + license issuance, mirroring the envelope format
// an offline issuer produces: base64(JSON { v, jwt, pqc: { alg, sig } }).
function makeVendor() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pqc = mldsaKeygen();
  function issue({ tier = 'pro', pqcAlg = PQC_ALG, pqcSig, omitPqc = false } = {}) {
    const innerJwt = jwt.sign(
      {
        sub: 'synthetic-vendor-licensee',
        iss: 'controlweave',
        aud: 'controlweave-license',
        tier,
        seats: 10,
        features: [],
        iat: Math.floor(Date.now() / 1000),
      },
      privateKey,
      { algorithm: 'RS256' }
    );
    if (omitPqc) return { licenseKey: innerJwt, innerJwt };
    const sig = pqcSig !== undefined ? pqcSig : mldsaSign(innerJwt, pqc.secretKey);
    const envelope = { v: 2, jwt: innerJwt, pqc: { alg: pqcAlg, sig } };
    return {
      licenseKey: Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64'),
      innerJwt,
      envelope,
    };
  }
  return { privateKey, publicKey, pqc, issue };
}

function setVendorEnv(vendor, { withPqc = true } = {}) {
  process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
  if (withPqc) process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqc.publicKey;
  else delete process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY;
}

function reEnvelope(envelope, mutate) {
  const copy = JSON.parse(JSON.stringify(envelope));
  mutate(copy);
  return Buffer.from(JSON.stringify(copy), 'utf8').toString('base64');
}

test('A2.3 refuses a plain JWT when a vendor PQC key is configured', () => {
  const vendor = makeVendor();
  setVendorEnv(vendor);
  const { licenseKey } = vendor.issue({ omitPqc: true });
  const res = licenseService.validateLicenseKey(licenseKey);
  expect(res.valid).toBe(false);
  expect(res.error).toMatch(/post-quantum|ML-DSA-87/i);
});

describe('A1 ML-DSA-87 parameter set', () => {
  test('A1.1 PQC_ALG is ML-DSA-87 and keygen/sign/verify round-trips', () => {
    expect(PQC_ALG).toBe('ML-DSA-87');
    const { publicKey, secretKey, alg } = mldsaKeygen();
    expect(alg).toBe('ML-DSA-87');
    const sig = mldsaSign('hybrid-license-payload', secretKey);
    expect(mldsaVerify('hybrid-license-payload', sig, publicKey)).toBe(true);
    expect(mldsaVerify('tampered', sig, publicKey)).toBe(false);
  });

  test('A1.3 decoded sizes are pubkey 2592, secret 4896, signature 4627 bytes', () => {
    const { publicKey, secretKey } = mldsaKeygen();
    const sig = mldsaSign('size-check', secretKey);
    expect(Buffer.from(publicKey, 'base64')).toHaveLength(2592);
    expect(Buffer.from(secretKey, 'base64')).toHaveLength(4896);
    expect(Buffer.from(sig, 'base64')).toHaveLength(4627);
  });

  test('A1.3 wrong-size public key is a clear configuration error, not invalid signature', () => {
    const vendor = makeVendor();
    process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey;
    process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = Buffer.alloc(100).toString('base64');
    const { licenseKey } = vendor.issue();
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/misconfigur/i);
    expect(res.error).not.toMatch(/signature is invalid/i);
  });

  test('A1.3 wrong-size secret key fails signing with a configuration error', () => {
    expect(() => mldsaSign('msg', Buffer.alloc(64).toString('base64'))).toThrow(/misconfigur|4896/i);
  });

  test('A1.2 refuses ML-DSA-65, missing alg, and other alg when PQC key configured', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    // Refusal fixture only: a correctly formed ML-DSA-65 signature.
    const { ml_dsa65 } = require('@noble/post-quantum/ml-dsa.js');
    const legacy = ml_dsa65.keygen();
    const { envelope, innerJwt } = vendor.issue();
    const legacySig = Buffer.from(ml_dsa65.sign(Buffer.from(innerJwt, 'utf8'), legacy.secretKey)).toString('base64');
    const cases = [
      reEnvelope(envelope, (e) => { e.pqc = { alg: 'ML-DSA-65', sig: legacySig }; }),
      reEnvelope(envelope, (e) => { delete e.pqc.alg; }),
      reEnvelope(envelope, (e) => { e.pqc.alg = 'ML-DSA-44'; }),
      reEnvelope(envelope, (e) => { e.pqc.alg = 'ml-dsa-87'; }),
    ];
    for (const key of cases) {
      expect(licenseService.validateLicenseKey(key).valid).toBe(false);
    }
  });
});

test('A1.5 hybrid license envelope is far below body/DB/form limits', async () => {
  // Body limit is 2mb (backend/src/server.js express.json), license_key and
  // local_pqc_public_key are TEXT columns, and the activation textareas set
  // no maxLength. The longer ML-DSA-87 envelope must fit all of them.
  const community = await licenseService.generateCommunityKey('synthetic-org');
  expect(community.licenseKey.length).toBeLessThan(16384);
  expect(community.licenseKey.length).toBeLessThan(2 * 1024 * 1024);
  expect(Buffer.from(community.pqcPublicKey, 'base64')).toHaveLength(2592);
});

describe('A2.3 vendor pair table', () => {
  test('A2.3 vendor+PQC: both signatures valid accepts, pqc=verified', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const { licenseKey } = vendor.issue();
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
    expect(res.tier).toBe('pro');
  });

  test('A2.3 vendor+PQC: empty, malformed, wrong-size and wrong PQC signature refuse', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const { envelope } = vendor.issue();
    const other = mldsaKeygen();
    const { innerJwt } = vendor.issue();
    const cases = [
      reEnvelope(envelope, (e) => { e.pqc.sig = ''; }),
      reEnvelope(envelope, (e) => { e.pqc.sig = '!!!not-base64!!!'; }),
      reEnvelope(envelope, (e) => { e.pqc.sig = Buffer.alloc(100).toString('base64'); }),
      reEnvelope(envelope, (e) => { delete e.pqc; }),
      reEnvelope(envelope, (e) => { e.pqc = {}; }),
      // Valid ML-DSA-87 signature, but from a different key.
      reEnvelope(envelope, (e) => { e.pqc.sig = mldsaSign(innerJwt, other.secretKey); }),
    ];
    for (const key of cases) {
      expect(licenseService.validateLicenseKey(key).valid).toBe(false);
    }
  });

  test('A2.3 vendor without PQC: plain JWT accepts, pqc=absent', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor, { withPqc: false });
    const { licenseKey } = vendor.issue({ omitPqc: true });
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('absent');
  });

  test('A2.3 vendor without PQC: hybrid license accepts, pqc=not_checked', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor, { withPqc: false });
    const { licenseKey } = vendor.issue();
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('not_checked');
  });

  test('A2.1 vendor classical key never mixes with a local PQC key', async () => {
    const vendor = makeVendor();
    const community = await licenseService.generateCommunityKey('synthetic-org');
    licenseService.setLocalPublicKey(community.publicKey, community.pqcPublicKey);
    setVendorEnv(vendor, { withPqc: false });
    const { licenseKey } = vendor.issue({ omitPqc: true });
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('absent');
  });
});

describe('A2.3 local (community) pair table', () => {
  test('A2.3 local+PQC: both signatures valid accepts, pqc=verified', async () => {
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const res = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
    expect(res.tier).toBe('community');
  });

  test('A2.3 local+PQC: plain JWT and wrong PQC signature refuse', async () => {
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const envelope = JSON.parse(Buffer.from(community.licenseKey, 'base64').toString('utf8'));
    const plain = licenseService.validateLicenseKey(envelope.jwt, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    expect(plain.valid).toBe(false);
    const wrongKey = mldsaKeygen();
    const wrong = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, wrongKey.publicKey)
    );
    expect(wrong.valid).toBe(false);
  });

  test('A2.3 local without PQC (pre-change): hybrid community license accepts, pqc=not_checked', async () => {
    const community = await licenseService.generateCommunityKey('synthetic-org');
    // Pre-change row: local classical key saved, no local PQC key saved.
    licenseService.setLocalPublicKey(community.publicKey, null);
    const res = licenseService.validateLicenseKey(community.licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('not_checked');
  });

  test('A2.1 local classical key never mixes with a vendor PQC key', async () => {
    const vendor = makeVendor();
    const community = await licenseService.generateCommunityKey('synthetic-org');
    licenseService.setLocalPublicKey(community.publicKey, community.pqcPublicKey);
    // Vendor PQC key configured, vendor classical key not: the local pair
    // alone decides, so the server does not refuse its own community license.
    process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = vendor.pqc.publicKey;
    const res = licenseService.validateLicenseKey(community.licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
  });
});

describe('A2.2/A2.6 persistence and restart simulation (mock pool; PG BLOCKED)', () => {
  function mockPool() {
    const state = { row: null, queries: [] };
    return {
      state,
      async query(sql, params) {
        state.queries.push({ sql, params });
        if (/^\s*INSERT INTO server_license/i.test(sql)) {
          state.row = {
            license_key: params[0],
            tier: params[1],
            licensee: params[2],
            seats: params[3],
            maintenance_until: params[4],
            activated_by_user_id: params[5],
            local_public_key: params[6],
            local_pqc_public_key: params[7] !== undefined ? params[7] : null,
          };
          return { rows: [] };
        }
        if (/^\s*SELECT/i.test(sql)) {
          return { rows: state.row ? [state.row] : [] };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
    };
  }

  test('A2.2 save + load round-trips local_pqc_public_key beside local_public_key', async () => {
    const pool = mockPool();
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const result = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    await licenseService.saveLicenseToDb(
      pool, community.licenseKey, result, null, community.publicKey, community.pqcPublicKey
    );
    expect(pool.state.queries[0].sql).toMatch(/local_pqc_public_key/);
    const loaded = await licenseService.loadLicenseKeyFromDb(pool);
    expect(loaded.licenseKey).toBe(community.licenseKey);
    expect(loaded.localPublicKey).toBe(community.publicKey);
    expect(loaded.localPqcPublicKey).toBe(community.pqcPublicKey);
  });

  test('A2.2 load falls back when local_pqc_public_key column is not migrated yet', async () => {
    let calls = 0;
    const pool = {
      async query(sql) {
        calls += 1;
        if (/local_pqc_public_key/.test(sql)) {
          const err = new Error('column does not exist');
          err.code = '42703';
          throw err;
        }
        return { rows: [{ license_key: 'stored-key', local_public_key: 'pem' }] };
      },
    };
    const loaded = await licenseService.loadLicenseKeyFromDb(pool);
    expect(calls).toBe(2);
    expect(loaded).toEqual({
      licenseKey: 'stored-key',
      localPublicKey: 'pem',
      localPqcPublicKey: null,
    });
  });

  test('A2 community license verifies after restart with a different vendor PQC key configured', async () => {
    const pool = mockPool();
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const result = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    await licenseService.saveLicenseToDb(
      pool, community.licenseKey, result, null, community.publicKey, community.pqcPublicKey
    );
    // Restart: in-process keys gone, a different vendor PQC key now in env.
    clearLicenseEnv();
    process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = mldsaKeygen().publicKey;
    const loaded = await licenseService.loadLicenseKeyFromDb(pool);
    licenseService.setLocalPublicKey(loaded.localPublicKey, loaded.localPqcPublicKey);
    const res = licenseService.validateLicenseKey(loaded.licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
  });

  test('A1.4/A2 issued vendor license activates, survives restart, and verifies', async () => {
    // scripts/issue-license.js is absent in this edition; issuance is
    // simulated here with throwaway keys in the same envelope format.
    const pool = mockPool();
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const { licenseKey } = vendor.issue();
    const activated = licenseService.validateLicenseKey(licenseKey);
    expect(activated.valid).toBe(true);
    expect(activated.pqc).toBe('verified');
    await licenseService.saveLicenseToDb(pool, licenseKey, activated, null, null, null);
    // Restart: no in-process state; vendor pair still configured via env.
    licenseService.setLocalPublicKey(null, null);
    const loaded = await licenseService.loadLicenseKeyFromDb(pool);
    expect(loaded.localPublicKey).toBeNull();
    const res = licenseService.validateLicenseKey(loaded.licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
  });

  test('A2.6 refused env license is logged as refused, without the license', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const { licenseKey } = vendor.issue({ omitPqc: true });
    process.env.LICENSE_KEY = licenseKey;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = licenseService.loadLicenseFromEnv();
      expect(res.valid).toBe(false);
      const lines = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(lines).toMatch(/refused/i);
      expect(lines).not.toContain(licenseKey);
    } finally {
      warn.mockRestore();
    }
  });

  test('A2.4 loadLicenseFromEnv logs pqc status, never the license or signature', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const { licenseKey, envelope } = vendor.issue();
    process.env.LICENSE_KEY = licenseKey;
    const info = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const res = licenseService.loadLicenseFromEnv();
      expect(res.valid).toBe(true);
      expect(res.pqc).toBe('verified');
      const lines = info.mock.calls.map((c) => String(c[0])).join('\n');
      expect(lines).toMatch(/verified/);
      expect(lines).not.toContain(licenseKey);
      expect(lines).not.toContain(envelope.pqc.sig);
    } finally {
      info.mockRestore();
    }
  });
});

describe('review fix round (P1-3/P2/P3, parity with Pro Part A)', () => {
  // A self-signed license at a paid tier, signed with a local pair.
  function makeLocalPaidLicense(tier = 'enterprise') {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const pqc = mldsaKeygen();
    const innerJwt = jwt.sign(
      { sub: 'synthetic-local', iss: 'controlweave', aud: 'controlweave-license',
        tier, seats: -1, features: [], iat: Math.floor(Date.now() / 1000) },
      privateKey, { algorithm: 'RS256' }
    );
    const licenseKey = Buffer.from(JSON.stringify(
      { v: 2, jwt: innerJwt, pqc: { alg: PQC_ALG, sig: mldsaSign(innerJwt, pqc.secretKey) } }
    ), 'utf8').toString('base64');
    return { licenseKey, innerJwt, publicKey, pqcPublicKey: pqc.publicKey };
  }

  test('A2.1 local pair refuses a self-signed enterprise license (explicit pair)', () => {
    const local = makeLocalPaidLicense('enterprise');
    const res = licenseService.validateLicenseKey(local.licenseKey, licenseService.localKeyPair(local.publicKey, local.pqcPublicKey)
    );
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/community/i);
  });

  test('A2.1 local pair refuses paid tiers via default resolution too', () => {
    const local = makeLocalPaidLicense('pro');
    licenseService.setLocalPublicKey(local.publicKey, local.pqcPublicKey);
    const res = licenseService.validateLicenseKey(local.licenseKey);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/community/i);
  });

  test('A2.1 loadLicenseFromEnv never falls back to the local pair', () => {
    const local = makeLocalPaidLicense('enterprise');
    licenseService.setLocalPublicKey(local.publicKey, local.pqcPublicKey);
    // No vendor classical key configured; env license signed by local pair.
    process.env.LICENSE_KEY = local.licenseKey;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = licenseService.loadLicenseFromEnv();
      expect(res.valid).toBe(false);
      const lines = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(lines).toMatch(/refused/i);
      expect(lines).not.toContain(local.licenseKey);
    } finally { warn.mockRestore(); }
  });

  test('A1.5 env keys normalize escaped-newline PEM and line-wrapped PQC key', () => {
    const vendor = makeVendor();
    process.env.CONTROLWEAVE_LICENSE_PUBKEY = vendor.publicKey.replace(/\n/g, '\\n');
    process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY =
      vendor.pqc.publicKey.replace(/(.{64})/g, '$1\n');
    const { licenseKey } = vendor.issue();
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(true);
    expect(res.pqc).toBe('verified');
  });

  test('A2.4 pqc status is present on refusal results', () => {
    const vendor = makeVendor();
    setVendorEnv(vendor);
    const plain = vendor.issue({ omitPqc: true });
    const plainRes = licenseService.validateLicenseKey(plain.licenseKey);
    expect(plainRes.valid).toBe(false);
    expect(plainRes.pqc).toBe('absent');
    const { envelope } = vendor.issue();
    const wrongSig = reEnvelope(envelope, (e) => { e.pqc.sig = mldsaSign('x', mldsaKeygen().secretKey); });
    const wrongRes = licenseService.validateLicenseKey(wrongSig);
    expect(wrongRes.valid).toBe(false);
    expect(wrongRes.pqc).toBe('not_checked');
    clearLicenseEnv();
    const noKeyRes = licenseService.validateLicenseKey(plain.licenseKey);
    expect(noKeyRes.valid).toBe(false);
    expect(noKeyRes.pqc).toBe('absent');
  });

  test('A2.3 classical signature is checked before the PQC signature', () => {
    const vendor = makeVendor();
    const other = makeVendor();
    // Wrong classical key AND wrong-size PQC key: classical error wins.
    process.env.CONTROLWEAVE_LICENSE_PUBKEY = other.publicKey;
    process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY = Buffer.alloc(100).toString('base64');
    const { licenseKey } = vendor.issue();
    const res = licenseService.validateLicenseKey(licenseKey);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/invalid license/i);
    expect(res.error).not.toMatch(/misconfigur/i);
  });

  test('A2.1 no half-pair setter is exported', () => {
    expect(licenseService.setLocalPqcPublicKey).toBeUndefined();
  });

  test('A2.2 save falls back past both missing local-key columns and logs the drop', async () => {
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const result = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    const sqls = [];
    const pool = {
      async query(sql) {
        sqls.push(sql);
        if (/local_pqc_public_key|local_public_key/.test(sql)) {
          const err = new Error('column does not exist'); err.code = '42703'; throw err;
        }
        return { rows: [] };
      },
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await licenseService.saveLicenseToDb(
        pool, community.licenseKey, result, null, community.publicKey, community.pqcPublicKey
      );
      expect(sqls).toHaveLength(3);
      const lines = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(lines).toMatch(/local_keys_not_persisted/);
      expect(lines).not.toContain(community.pqcPublicKey);
    } finally { warn.mockRestore(); }
  });

  test('A2.2 save logs when only the PQC local key cannot be stored (175 missing)', async () => {
    const community = await licenseService.generateCommunityKey('synthetic-org');
    const result = licenseService.validateLicenseKey(community.licenseKey, licenseService.localKeyPair(community.publicKey, community.pqcPublicKey)
    );
    const pool = {
      async query(sql) {
        if (/local_pqc_public_key/.test(sql)) {
          const err = new Error('column does not exist'); err.code = '42703'; throw err;
        }
        return { rows: [] };
      },
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await licenseService.saveLicenseToDb(
        pool, community.licenseKey, result, null, community.publicKey, community.pqcPublicKey
      );
      const lines = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(lines).toMatch(/local_keys_not_persisted/);
      expect(lines).toMatch(/local_pqc_public_key/);
    } finally { warn.mockRestore(); }
  });

  test('A2.2 load falls back to license_key only when both local columns are missing', async () => {
    const pool = {
      async query(sql) {
        if (/local_/.test(sql)) {
          const err = new Error('column does not exist'); err.code = '42703'; throw err;
        }
        return { rows: [{ license_key: 'stored-key' }] };
      },
    };
    const loaded = await licenseService.loadLicenseKeyFromDb(pool);
    expect(loaded).toEqual({
      licenseKey: 'stored-key', localPublicKey: null, localPqcPublicKey: null,
    });
  });
});
