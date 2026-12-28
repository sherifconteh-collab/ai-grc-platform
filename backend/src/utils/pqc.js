// @tier: community
'use strict';

// Hybrid license signing: RSA-3072 plus ML-DSA-87, the signature parameter
// set listed in CNSA 2.0. This is not a claim of CNSA 2.0 compliance or FIPS
// validation. ML-DSA-87 (FIPS 204) via the pure-JS @noble/post-quantum
// library (no native deps, Node 20.19+/22 require(ESM)).
const { ml_dsa87 } = require('@noble/post-quantum/ml-dsa.js');

// Fixed on purpose: the algorithm name and decoded sizes below are the
// FIPS 204 ML-DSA-87 parameter set, not operator-tunable settings. A key or
// signature of any other size belongs to a different parameter set and must
// be refused, never silently accepted.
const PQC_ALG = 'ML-DSA-87';
const PQC_PUBLIC_KEY_BYTES = 2592;
const PQC_SECRET_KEY_BYTES = 4896;
const PQC_SIGNATURE_BYTES = 4627;

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  return Buffer.from(String(input), 'utf8');
}

// Strict base64 decode: Buffer.from(..., 'base64') silently ignores invalid
// characters, which would let malformed keys/signatures through to verify.
// Returns null for anything that is not canonical base64.
function decodeBase64(value) {
  if (typeof value !== 'string' || value.length === 0) return null;
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) || trimmed.length % 4 !== 0) return null;
  const decoded = Buffer.from(trimmed, 'base64');
  if (decoded.toString('base64') !== trimmed) return null;
  return decoded;
}

function keySizeError(kind, expectedBytes, actualBytes) {
  const err = new Error(
    `ML-DSA-87 ${kind} key is misconfigured: expected a base64-encoded ` +
    `${expectedBytes}-byte key, got ${actualBytes} byte(s). Check the ` +
    'configured license key pair; this is a configuration error, not an ' +
    'invalid license signature.'
  );
  err.code = 'PQC_KEY_MISCONFIGURED';
  return err;
}

/**
 * Generate an ML-DSA-87 keypair. Returns base64-encoded keys for storage/env.
 */
function mldsaKeygen() {
  const { publicKey, secretKey } = ml_dsa87.keygen();
  if (publicKey.length !== PQC_PUBLIC_KEY_BYTES) {
    throw keySizeError('public', PQC_PUBLIC_KEY_BYTES, publicKey.length);
  }
  if (secretKey.length !== PQC_SECRET_KEY_BYTES) {
    throw keySizeError('secret', PQC_SECRET_KEY_BYTES, secretKey.length);
  }
  return {
    alg: PQC_ALG,
    publicKey: Buffer.from(publicKey).toString('base64'),
    secretKey: Buffer.from(secretKey).toString('base64'),
  };
}

/**
 * Sign a message (string|Uint8Array) with a base64-encoded secret key.
 * Returns the base64-encoded signature. Throws a configuration error when
 * the secret key is not a 4896-byte ML-DSA-87 key.
 */
function mldsaSign(message, secretKeyB64) {
  const sk = decodeBase64(secretKeyB64);
  if (!sk || sk.length !== PQC_SECRET_KEY_BYTES) {
    throw keySizeError('secret', PQC_SECRET_KEY_BYTES, sk ? sk.length : 0);
  }
  const sig = ml_dsa87.sign(toBytes(message), sk);
  return Buffer.from(sig).toString('base64');
}

/**
 * Check a configured base64 public key before any verification: throws a
 * configuration error when it is not a 2592-byte ML-DSA-87 key, so a
 * wrong-size key is never reported as an invalid license signature.
 */
function assertPqcPublicKey(publicKeyB64) {
  const pk = decodeBase64(publicKeyB64);
  if (!pk || pk.length !== PQC_PUBLIC_KEY_BYTES) {
    throw keySizeError('public', PQC_PUBLIC_KEY_BYTES, pk ? pk.length : 0);
  }
  return pk;
}

/**
 * Verify a base64 signature over a message against a base64 public key.
 * Returns false on a malformed or wrong-size signature or a signature that
 * does not verify. Throws a configuration error on a wrong-size public key.
 */
function mldsaVerify(message, sigB64, publicKeyB64) {
  const pk = assertPqcPublicKey(publicKeyB64);
  const sig = decodeBase64(sigB64);
  if (!sig || sig.length !== PQC_SIGNATURE_BYTES) return false;
  try {
    return ml_dsa87.verify(sig, toBytes(message), pk);
  } catch {
    return false;
  }
}

module.exports = {
  PQC_ALG,
  PQC_PUBLIC_KEY_BYTES,
  PQC_SECRET_KEY_BYTES,
  PQC_SIGNATURE_BYTES,
  mldsaKeygen,
  mldsaSign,
  mldsaVerify,
  assertPqcPublicKey,
};
