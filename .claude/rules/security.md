# Security defaults

These thresholds are part of the v3.0.0 contract. Lowering any of them is a breaking change.

## Authentication

- `jwt.verify(token, JWT_SECRET, JWT_VERIFY_OPTIONS)` — always pass an explicit `algorithms` allow-list. Tokens are signed **HS384** (CNSA Suite 1.0 SHA-384+ floor). The allow-list is `['HS384','HS256']` only during the rotation window so existing sessions survive; drop `'HS256'` once pre-cutover tokens have expired (≥ refresh-token TTL).
- `bcrypt.hash(password, BCRYPT_COST)` where `BCRYPT_COST >= 14` (use 14 consistently across all password-hash call sites).
- Integrity/token hashing uses **SHA-384** (`utils/encrypt.js` `sha384`/`hashToken`); lookups accept legacy SHA-256 transitionally via `tokenHashCandidates`.
- Webhook HMAC signatures use **HMAC-SHA-384** (`sha384=` prefix); inbound verification accepts legacy SHA-256 transitionally.
- Asymmetric keys ≥ RSA-3072 / P-384. Hybrid license signing: RSA-3072 plus ML-DSA-87, the signature parameter set listed in CNSA 2.0. This is not a claim of CNSA 2.0 compliance or FIPS validation. (`utils/pqc.js`; classical + PQC keys are one pair, never mixed across vendor/local sources, and a configured PQC key makes the ML-DSA-87 signature required.)
- After successful `bcrypt.compare`, call `maybeUpgradePasswordHash(userId, password, currentHash)` to lazy-rotate legacy hashes.

## Sessions / cookies

- Refresh-token cookie (`utils/refreshCookie.js`) is always `HttpOnly`. `Secure` is forced in production. `SameSite` defaults to `None` (frontend and API are typically on different origins, which requires `None`) when `Secure`, else `Lax`; override with `REFRESH_COOKIE_SAMESITE=strict|lax|none` for a same-site deployment. CSRF is covered instead by the `X-CW-Client: web` header gate plus an `Origin` allow-list check (`originAllowed()`) — not by `SameSite=Strict`.
- Session TTL ≤ 24h; refresh token rotation on use.

## Inputs

- All user input flows through Zod or `requireFields(...)` validators in `middleware/validate.js`.
- Never trust `req.body.userId` / `req.body.organizationId`; derive from `req.user`.

## Secrets

- Never log API keys, JWT secrets, password hashes, or PII.
- Encrypted columns: `llm_configurations.*_api_key` (use `decryptKey()`).
