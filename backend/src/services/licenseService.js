// @tier: platform
'use strict';

/**
 * Perpetual License Service
 *
 * Validates offline license keys for customers who purchase ControlWeave
 * as a one-time perpetual license (like buying Office vs. subscribing to 365).
 *
 * License keys are RS256-signed JWTs issued by ControlWeave sales, carried
 * in a hybrid envelope with an ML-DSA-87 post-quantum signature.
 * Hybrid license signing: RSA-3072 plus ML-DSA-87, the signature parameter
 * set listed in CNSA 2.0. This is not a claim of CNSA 2.0 compliance or FIPS
 * validation.
 * The classical public key is set via CONTROLWEAVE_LICENSE_PUBKEY and its
 * ML-DSA-87 partner via CONTROLWEAVE_LICENSE_PQC_PUBKEY.
 * No network call is required — validation is fully offline.
 *
 * JWT payload schema:
 *   {
 *     sub: <organization-id or org-name>,
 *     iss: "controlweave",
 *     aud: "controlweave-license",
 *     tier: "community" | "pro" | "enterprise" | "govcloud",
 *     seats: <max-users | -1 for unlimited>,
 *     features: [...optional feature keys...],
 *     maintenance_until: "2027-03-11",   // optional maintenance expiry
 *     min_version: "2.5.0",              // optional minimum required platform version
 *     iat: <issued-at>,
 *     exp: <optional hard-expiry — omit for true perpetual>
 *   }
 *
 * Flow:
 *   1. Customer purchases perpetual license via contehconsulting@gmail.com
 *   2. Sales generates a signed JWT and delivers it as a license key
 *   3. Customer sets LICENSE_KEY=<jwt> in their .env
 *   4. On startup, this service validates the key and returns the entitlements
 *   5. edition.js reads the result to set the effective tier
 */

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { promisify } = require('util');
const { log } = require('../utils/logger');

// ── Verification key pairs (A2.1: classical + PQC are one pair, never mixed) ──
// Vendor pair: CONTROLWEAVE_LICENSE_PUBKEY + CONTROLWEAVE_LICENSE_PQC_PUBKEY
// from the environment, read per validation so the pair in force is always
// the configured one. Local pair: the public keys saved with a self-generated
// community license (server_license.local_public_key +
// local_pqc_public_key), restored at startup into _localPublicKey /
// _localPqcPublicKey. A license is checked against exactly one pair: the
// vendor PQC key never checks a local license, and vice versa. Callers that
// must be vendor-only (env license, activation) pass vendorKeyPair()
// explicitly; default resolution never substitutes the local pair for them.
let _localPublicKey = null;
let _localPqcPublicKey = null;

const VALID_TIERS = new Set(['community', 'pro', 'enterprise', 'govcloud']);

// PEMs supplied through environment variables often carry literal "\\n"
// escapes instead of newlines; normalize so the longer hybrid-era keys keep
// working (A1.5). A line-wrapped base64 PQC key is likewise unwrapped.
function normalizePem(value) {
  if (!value || typeof value !== 'string') return null;
  const pem = value.trim().replace(/\\n/g, '\n');
  return pem || null;
}

function normalizePqcKey(value) {
  if (!value || typeof value !== 'string') return null;
  const key = value.replace(/\s+/g, '');
  return key || null;
}

/** The vendor verification pair from the environment (either key may be null). */
function vendorKeyPair() {
  return {
    classicalPublicKey: normalizePem(process.env.CONTROLWEAVE_LICENSE_PUBKEY),
    pqcPublicKey: normalizePqcKey(process.env.CONTROLWEAVE_LICENSE_PQC_PUBKEY),
    source: 'vendor'
  };
}

/** A local (self-generated community license) verification pair. */
function localKeyPair(classicalPublicKey, pqcPublicKey) {
  return {
    classicalPublicKey: normalizePem(classicalPublicKey),
    pqcPublicKey: normalizePqcKey(pqcPublicKey),
    source: 'local'
  };
}

/**
 * Set the locally-generated key pair for verifying self-signed community
 * licenses. Called at startup when loading a generated license from the
 * database. The pair is set together: omitting the PQC key records a
 * pre-change local license with no saved PQC key (pqc = not_checked).
 * There is deliberately no half-pair setter.
 *
 * @param {string|null} pem - PEM-encoded RSA public key, or null to clear
 * @param {string|null} [pqcPublicKey] - base64 ML-DSA-87 public key
 */
function setLocalPublicKey(pem, pqcPublicKey = null) {
  _localPublicKey = normalizePem(pem);
  _localPqcPublicKey = normalizePqcKey(pqcPublicKey);
}

// Resolve the single pair a validation runs against. An explicit pair is
// used exactly as given (never completed from the environment or the local
// keys). Without one, the vendor pair wins when its classical key is
// configured; otherwise the local pair. A configured vendor PQC key alone
// does not pull a local license onto the vendor pair.
function _resolveKeyPair(keyPair) {
  if (keyPair) {
    return {
      classicalPublicKey: normalizePem(keyPair.classicalPublicKey),
      pqcPublicKey: normalizePqcKey(keyPair.pqcPublicKey),
      source: keyPair.source === 'local' ? 'local' : 'vendor'
    };
  }
  const vendor = vendorKeyPair();
  if (vendor.classicalPublicKey) return vendor;
  if (_localPublicKey) return localKeyPair(_localPublicKey, _localPqcPublicKey);
  return vendor;
}

/**
 * Validate a license key string and return entitlements.
 *
 * A2.3 table (classical signature must always verify first; ruling
 * confirmed by Sherif 2026-12-24 on the A1.2/A2.3 tension, identical in
 * both editions):
 *   pair HAS a PQC key (vendor configured or local saved): pqc.alg must
 *     equal ML-DSA-87 exactly and the signature must verify —
 *     ML-DSA-65/missing/empty/malformed/wrong signature, and plain JWTs,
 *     are refused.
 *   pair has NO PQC key: a classical-valid license is accepted whatever
 *     its PQC envelope (plain JWT, ML-DSA-87, or legacy ML-DSA-65 — the
 *     shape pre-change community licenses were stored in); pqc reported
 *     'not_checked' when an envelope is present, 'absent' when plain.
 * A local pair only ever grants the community tier.
 *
 * @param {string} licenseKey - hybrid envelope or plain JWT license key
 * @param {{classicalPublicKey: string|null, pqcPublicKey: string|null,
 *          source: 'vendor'|'local'}|null} [keyPair] - The one verification
 *   pair to check against (vendorKeyPair()/localKeyPair()). When omitted,
 *   the vendor pair is used if its classical key is configured, else the
 *   local pair restored at startup. Pairs are never mixed (A2.1).
 * @returns {{ valid: boolean, tier?: string, seats?: number, licensee?: string,
 *             maintenanceUntil?: string, features?: string[],
 *             pqc: 'verified'|'not_checked'|'absent', error?: string }}
 *   pqc is present on refusal too: 'verified' = ML-DSA-87 signature checked
 *   and valid; 'not_checked' = an envelope (even an empty-signature one) or
 *   a configured PQC key exists but the signature was not (successfully)
 *   verified; 'absent' = a plain JWT with no envelope and no PQC key in
 *   the pair. The license and its signatures are never logged.
 */
// A hybrid license is a base64(JSON) envelope { v, jwt, pqc:{alg,sig} }.
// A legacy license is a raw RS256 JWT. Returns the parsed envelope or null.
function _parseHybridLicense(licenseKey) {
  try {
    const decoded = Buffer.from(licenseKey.trim(), 'base64').toString('utf8');
    if (decoded.startsWith('{')) {
      const obj = JSON.parse(decoded);
      if (obj && typeof obj.jwt === 'string') return obj;
    }
  } catch (_err) { /* not an envelope — treat as raw JWT */ }
  return null;
}

function validateLicenseKey(licenseKey, keyPair = null) {
  if (!licenseKey || typeof licenseKey !== 'string' || licenseKey.trim().length === 0) {
    return { valid: false, pqc: 'absent', error: 'No license key provided' };
  }

  const pair = _resolveKeyPair(keyPair);
  const hybrid = _parseHybridLicense(licenseKey);
  const classicalJwt = hybrid ? hybrid.jwt : licenseKey.trim();
  const pqcField = hybrid && hybrid.pqc && typeof hybrid.pqc === 'object' ? hybrid.pqc : null;
  const pqcSig = pqcField && typeof pqcField.sig === 'string' && pqcField.sig.trim() ? pqcField.sig.trim() : null;
  // Status reported when validation stops before the PQC check: an envelope
  // (even with an empty/missing signature) counts as present.
  const uncheckedStatus = hybrid || pair.pqcPublicKey ? 'not_checked' : 'absent';

  if (!pair.classicalPublicKey) {
    return {
      valid: false,
      pqc: uncheckedStatus,
      error: pair.source === 'local'
        ? 'License verification public key not configured (no local public key saved with the license)'
        : 'License verification public key not configured (CONTROLWEAVE_LICENSE_PUBKEY)'
    };
  }

  // Classical signature first: it is always required, and checking it
  // before the PQC signature keeps error precedence and the cost of
  // unauthenticated input the same in both editions.
  let payload;
  try {
    payload = jwt.verify(classicalJwt, pair.classicalPublicKey, {
      algorithms: ['RS256', 'ES256'],
      issuer: 'controlweave',
      audience: 'controlweave-license'
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return { valid: false, pqc: uncheckedStatus, error: 'License key has expired' };
    }
    if (err.name === 'JsonWebTokenError') {
      return { valid: false, pqc: uncheckedStatus, error: `Invalid license key: ${err.message}` };
    }
    return { valid: false, pqc: uncheckedStatus, error: `License validation failed: ${err.message}` };
  }

  // Validate tier. A local (self-generated) pair grants community only:
  // whoever can write the saved local keys must not be able to mint a
  // paid tier (A2.1).
  const tier = String(payload.tier || '').toLowerCase();
  if (!VALID_TIERS.has(tier)) {
    return { valid: false, pqc: uncheckedStatus, error: `Invalid license tier: ${tier}` };
  }
  if (pair.source === 'local' && tier !== 'community') {
    return {
      valid: false,
      pqc: uncheckedStatus,
      error: 'Self-generated (local) licenses may only grant the community tier'
    };
  }

  // Post-quantum signature (A1.2/A2.3, ruling confirmed 2026-12-24). When
  // the selected pair HAS a PQC key, pqc.alg must equal ML-DSA-87 exactly
  // and the signature must verify — it is not checked only when the license
  // happens to carry one. When the pair has NO PQC key, the classical
  // signature alone decides, whatever envelope the license carries; a
  // wrong-algorithm signature that is never checked grants nothing beyond
  // the classical signature, which is still required.
  let pqcStatus;
  if (pair.pqcPublicKey) {
    const { PQC_ALG, assertPqcPublicKey, mldsaVerify } = require('../utils/pqc');
    try {
      // Decoded-size check before verify: a wrong-size configured key is a
      // configuration error, never an 'invalid signature'.
      assertPqcPublicKey(pair.pqcPublicKey);
    } catch (err) {
      return { valid: false, pqc: 'not_checked', error: err.message };
    }
    if (hybrid && (!pqcField || pqcField.alg !== PQC_ALG)) {
      // Fixed error string: pqc.alg is attacker-controlled and this error
      // is logged and returned, so its value is never echoed.
      return {
        valid: false,
        pqc: 'not_checked',
        error: `License post-quantum signature algorithm must be ${PQC_ALG} exactly`
      };
    }
    if (!pqcSig) {
      return {
        valid: false,
        pqc: hybrid ? 'not_checked' : 'absent',
        error: `License post-quantum (${PQC_ALG}) signature is missing, but a PQC public key is configured for this license; both signatures are required`
      };
    }
    if (!mldsaVerify(classicalJwt, pqcSig, pair.pqcPublicKey)) {
      return { valid: false, pqc: 'not_checked', error: `License post-quantum (${PQC_ALG}) signature is invalid` };
    }
    pqcStatus = 'verified';
  } else {
    pqcStatus = hybrid ? 'not_checked' : 'absent';
  }

  // Validate seats
  const seats = typeof payload.seats === 'number' ? payload.seats : -1;

  // Maintenance window (optional — perpetual licenses work forever,
  // but maintenance_until controls access to updates/support)
  const maintenanceUntil = payload.maintenance_until || null;

  // Minimum required platform version (optional — if set, self-hosted instances
  // below this version will receive a "required update" notification)
  const minVersion = payload.min_version || null;

  return {
    valid: true,
    tier,
    seats,
    licensee: payload.sub || 'unknown',
    maintenanceUntil,
    minVersion,
    features: Array.isArray(payload.features) ? payload.features : [],
    pqc: pqcStatus
  };
}

/**
 * Read LICENSE_KEY from env and validate on startup.
 * Returns the entitlements or null if no key / invalid key.
 */
function loadLicenseFromEnv() {
  const key = process.env.LICENSE_KEY || process.env.CONTROLWEAVE_LICENSE_KEY || '';
  if (!key.trim()) {
    return null; // No perpetual license configured — use subscription model
  }

  // An env license is a vendor license: check it against the vendor pair
  // only, never the restored local pair (A2.1/A2.6).
  const result = validateLicenseKey(key, vendorKeyPair());
  if (result.valid) {
    log('info', 'license.perpetual.loaded', {
      licensee: result.licensee,
      tier: result.tier,
      seats: result.seats,
      maintenanceUntil: result.maintenanceUntil,
      pqc: result.pqc
    });
  } else {
    // A refused env license is logged as refused. Never log the license
    // itself or any signature.
    log('warn', 'license.perpetual.refused', { error: result.error, pqc: result.pqc });
  }
  return result;
}

/**
 * Generate a fingerprint of the current license for display in admin panels.
 * Does NOT expose the full key.
 */
function licenseFingerprint(licenseKey) {
  if (!licenseKey) return null;
  const hash = crypto.createHash('sha256').update(licenseKey.trim()).digest('hex');
  return hash.substring(0, 12).toUpperCase();
}

/**
 * Persist an activated license key to the server_license database table.
 * Upserts — only one row (id = 1) ever exists.
 *
 * @param {object} pool - pg Pool instance
 * @param {string} licenseKey - The validated JWT license key
 * @param {{ tier, licensee, seats, maintenanceUntil }} licenseResult - Validated entitlements
 * @param {number|null} userId - The user who activated the license (for audit)
 * @param {string|null} [localPublicKey] - PEM public key for self-generated community licenses
 * @param {string|null} [localPqcPublicKey] - base64 ML-DSA-87 public key of
 *   that same local pair; saved beside local_public_key so the community
 *   license still verifies after a restart. Null clears both local keys
 *   (vendor license activation).
 */
async function saveLicenseToDb(pool, licenseKey, licenseResult, userId, localPublicKey = null, localPqcPublicKey = null) {
  const baseParams = [
    licenseKey.trim(),
    licenseResult.tier,
    licenseResult.licensee || null,
    typeof licenseResult.seats === 'number' ? licenseResult.seats : -1,
    licenseResult.maintenanceUntil || null,
    userId || null
  ];
  // Newest column set first; fall back when a migration has not run yet
  // (42703 = undefined_column: 175 local_pqc_public_key, then 097
  // local_public_key) rather than losing the license. A local community
  // license saved without its PQC key validates as pqc 'not_checked' until
  // regenerated after the migration; saved without either local key it
  // cannot re-verify as a local license after a restart. Dropping ANY local
  // key (classical or PQC) is logged — never silent.
  const attempts = [
    ['local_public_key', 'local_pqc_public_key'],
    ['local_public_key'],
    []
  ];
  const localValues = {
    local_public_key: localPublicKey || null,
    local_pqc_public_key: localPqcPublicKey || null
  };
  for (let i = 0; i < attempts.length; i++) {
    const localColumns = attempts[i];
    const columns = [
      'id', 'license_key', 'tier', 'licensee', 'seats', 'maintenance_until',
      'activated_by_user_id', 'activated_at', ...localColumns
    ];
    const values = ['1', '$1', '$2', '$3', '$4', '$5', '$6', 'NOW()',
      ...localColumns.map((_, j) => `$${7 + j}`)];
    const updates = [
      'license_key = EXCLUDED.license_key',
      'tier = EXCLUDED.tier',
      'licensee = EXCLUDED.licensee',
      'seats = EXCLUDED.seats',
      'maintenance_until = EXCLUDED.maintenance_until',
      'activated_by_user_id = EXCLUDED.activated_by_user_id',
      'activated_at = NOW()',
      ...localColumns.map((c) => `${c} = EXCLUDED.${c}`)
    ];
    try {
      await pool.query(
        `INSERT INTO server_license (${columns.join(', ')})
         VALUES (${values.join(', ')})
         ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`,
        [...baseParams, ...localColumns.map((c) => localValues[c])]
      );
      const droppedLocalKeys = [
        ...(localPublicKey && !localColumns.includes('local_public_key') ? ['local_public_key'] : []),
        ...(localPqcPublicKey && !localColumns.includes('local_pqc_public_key') ? ['local_pqc_public_key'] : [])
      ];
      if (droppedLocalKeys.length > 0) {
        log('warn', 'license.local_keys_not_persisted', {
          droppedLocalKeys,
          note: droppedLocalKeys.includes('local_public_key')
            ? 'server_license has no local_public_key column yet (migration 097 not applied); the stored license cannot re-verify as a local license after a restart until migrations run and it is regenerated.'
            : 'server_license has no local_pqc_public_key column yet (migration 175 not applied); the local PQC public key was not stored, so the stored license validates as pqc not_checked after a restart until migrations run and it is regenerated.'
        });
      }
      return;
    } catch (err) {
      if (!err || err.code !== '42703' || i === attempts.length - 1) throw err;
    }
  }
}

/**
 * Load the persisted license key from the server_license database table.
 * Returns { licenseKey, localPublicKey, localPqcPublicKey }, or all-null
 * if no key is stored or the table does not exist yet (fresh install).
 *
 * @param {object} pool - pg Pool instance
 * @returns {Promise<{ licenseKey: string|null, localPublicKey: string|null,
 *                     localPqcPublicKey: string|null }>}
 */
async function loadLicenseKeyFromDb(pool) {
  // Newest column set first; fall back when a migration has not run yet
  // (42703 = undefined_column: 175 local_pqc_public_key, then 097
  // local_public_key) instead of dropping the stored license. A missing
  // local PQC key loads as null (pre-change, pqc = not_checked).
  const columnSets = [
    'license_key, local_public_key, local_pqc_public_key',
    'license_key, local_public_key',
    'license_key'
  ];
  for (const columns of columnSets) {
    try {
      const result = await pool.query(
        `SELECT ${columns} FROM server_license WHERE id = 1 LIMIT 1`
      );
      const row = result.rows[0] || {};
      return {
        licenseKey: row.license_key || null,
        localPublicKey: row.local_public_key || null,
        localPqcPublicKey: row.local_pqc_public_key || null
      };
    } catch (err) {
      // 42P01 = undefined_table — expected on fresh installs before
      // migrations run.
      if (err.code === '42P01') {
        return { licenseKey: null, localPublicKey: null, localPqcPublicKey: null };
      }
      if (err.code !== '42703' || columns === columnSets[columnSets.length - 1]) {
        // Any other DB error (connectivity, auth, etc.) should be surfaced.
        log('error', 'license.db_load_error', { error: err.message, code: err.code });
        throw err;
      }
    }
  }
  return { licenseKey: null, localPublicKey: null, localPqcPublicKey: null };
}

/**
 * Optional async heartbeat to a hosted license server.
 *
 * Disabled by default — only runs when LICENSE_HEARTBEAT_URL is set in env.
 * Community-tier self-hosted installations work fully offline; this is only
 * useful for paid-tier operators who want real-time revocation capability.
 *
 * Design principles:
 *   - NEVER mandatory — a failed/unreachable heartbeat never revokes access.
 *   - NEVER synchronous — always fires-and-forgets; never blocks a request.
 *   - Graceful degradation — connectivity errors are logged as warnings only.
 *
 * The heartbeat POSTs { fingerprint } to LICENSE_HEARTBEAT_URL and expects:
 *   { valid: true }                          — license is active
 *   { valid: false, reason: "..." }          — license was revoked (log only)
 *
 * Even when the server responds with valid:false, access is NOT revoked
 * automatically. A human must investigate and act (e.g. update the key).
 *
 * @param {string} licenseKey - The active license JWT
 */
async function heartbeatCheck(licenseKey) {
  const rawUrl = (process.env.LICENSE_HEARTBEAT_URL || '').trim();
  if (!rawUrl) return; // Disabled by default — no internet check

  const fingerprint = licenseFingerprint(licenseKey);
  const body = JSON.stringify({ fingerprint });

  try {
    const url = new URL(rawUrl);
    const lib = url.protocol === 'https:' ? require('https') : require('http');

    await new Promise((resolve) => {
      const req = lib.request(
        {
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: url.pathname + url.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            'User-Agent': 'ControlWeave-License-Heartbeat/1.0'
          },
          timeout: 8000
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => { data += chunk; });
          res.on('end', () => {
            try {
              const json = JSON.parse(data);
              if (json.valid === false) {
                log('warn', 'license.heartbeat.revoked', {
                  reason: json.reason || 'License flagged invalid by heartbeat server — review your license key',
                  action: 'No automatic action taken. Investigate and re-activate if needed.'
                });
              } else {
                log('info', 'license.heartbeat.ok', { fingerprint });
              }
            } catch {
              // Non-JSON or empty response — treat as inconclusive, not failure
              log('warn', 'license.heartbeat.bad_response', { status: res.statusCode });
            }
            resolve();
          });
        }
      );
      req.on('error', (err) => {
        log('warn', 'license.heartbeat.unreachable', {
          error: err.message,
          note: 'Heartbeat server unreachable — offline validation still active'
        });
        resolve(); // Never reject; failure is non-fatal
      });
      req.on('timeout', () => {
        req.destroy();
        log('warn', 'license.heartbeat.timeout', {
          note: 'Heartbeat timed out — offline validation still active'
        });
        resolve();
      });
      req.write(body);
      req.end();
    });
  } catch (err) {
    log('warn', 'license.heartbeat.error', { error: err.message });
  }
}

/**
 * Generate a self-signed community license key and matching RSA public key.
 *
 * Used by self-hosted community deployments that haven't purchased a paid tier.
 * The community tier is free — there is no commercial key required. Generating
 * a local key records the installation as a licensed community deployment and
 * enables the license fingerprint display in admin panels.
 *
 * Returned:
 *   licenseKey    — hybrid envelope (RS256 JWT + ML-DSA-87 signature)
 *   publicKey     — PEM RSA public key; stored in server_license.local_public_key
 *   pqcPublicKey  — base64 ML-DSA-87 public key; stored in
 *                   server_license.local_pqc_public_key
 *
 * The key pair is ephemeral — only the signed JWT and public key are persisted.
 * The private key is discarded after signing.
 *
 * @param {string} licensee - Org name or identifier for the licensee field
 * @param {number} [seats]  - Max users; -1 means unlimited (default)
 * @returns {Promise<{ licenseKey: string, publicKey: string, pqcPublicKey: string }>}
 */
async function generateCommunityKey(licensee = 'community', seats = -1) {
  const generateKeyPair = promisify(crypto.generateKeyPair);

  // RSA-3072 classical half of the hybrid pair (see utils/pqc.js).
  const { privateKey, publicKey } = await generateKeyPair('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  // Community licenses are perpetual — no exp claim so the JWT never hard-expires.
  // maintenance_until is 5 years from now; this only affects update entitlement
  // display, not access.
  const maintenanceUntil = new Date(Date.now() + 5 * 365.25 * 24 * 60 * 60 * 1000)
    .toISOString()
    .substring(0, 10);

  const payload = {
    sub: String(licensee).trim() || 'community',
    iss: 'controlweave',
    aud: 'controlweave-license',
    tier: 'community',
    seats: typeof seats === 'number' && seats !== 0 ? seats : -1,
    features: [],
    maintenance_until: maintenanceUntil,
    iat: Math.floor(Date.now() / 1000)
    // No exp — true perpetual
  };

  const innerJwt = jwt.sign(payload, privateKey, { algorithm: 'RS256' });

  // Hybrid envelope: attach a detached ML-DSA-87 (post-quantum) signature
  // over the classical JWT. The returned pqcPublicKey is the local pair's
  // PQC half — the caller must save it beside publicKey (server_license
  // .local_pqc_public_key) or the license cannot be PQC-verified after a
  // restart. Both private keys are discarded after signing.
  const { mldsaKeygen, mldsaSign, PQC_ALG } = require('../utils/pqc');
  const pqc = mldsaKeygen();
  const pqcSig = mldsaSign(innerJwt, pqc.secretKey);
  const licenseKey = Buffer.from(
    JSON.stringify({ v: 2, jwt: innerJwt, pqc: { alg: PQC_ALG, sig: pqcSig } }),
    'utf8'
  ).toString('base64');

  return { licenseKey, publicKey, pqcPublicKey: pqc.publicKey };
}

module.exports = {
  validateLicenseKey,
  loadLicenseFromEnv,
  licenseFingerprint,
  saveLicenseToDb,
  loadLicenseKeyFromDb,
  heartbeatCheck,
  generateCommunityKey,
  setLocalPublicKey,
  vendorKeyPair,
  localKeyPair,
  VALID_TIERS
};
