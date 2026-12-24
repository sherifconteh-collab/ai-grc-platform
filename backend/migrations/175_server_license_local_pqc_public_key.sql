-- Migration 175: Store locally-generated ML-DSA-87 public key alongside license
--
-- Why: hybrid license verification treats the classical (RSA-3072) and
-- post-quantum (ML-DSA-87) public keys as one pair. A self-generated
-- community license already saves its classical half in
-- server_license.local_public_key (migration 097); without the PQC half the
-- license could not be PQC-verified after a restart, and a configured
-- vendor PQC key made the server refuse its own community license.
-- Saving the local PQC public key beside the classical one lets the local
-- pair be restored at startup and verified as a pair, never mixed with the
-- vendor pair from the environment.
--
-- Nullable: vendor licenses and pre-change community licenses have no local
-- PQC key. Those load with local_pqc_public_key NULL and report
-- pqc = not_checked / absent instead of being refused.
--
-- Ships with the hybrid license verification change (ML-DSA-87); no version
-- bump is made by that change itself.

ALTER TABLE server_license
  ADD COLUMN IF NOT EXISTS local_pqc_public_key TEXT;

COMMENT ON COLUMN server_license.local_pqc_public_key IS
  'Base64-encoded ML-DSA-87 public key stored when the license was generated '
  'locally via POST /api/v1/license/generate-community. Restored beside '
  'local_public_key at startup so the local classical+PQC pair verifies the '
  'community license after a restart. NULL for vendor licenses and '
  'pre-change community licenses. TEXT is appropriate here because the key '
  'is a base64-encoded ASCII string. No index is needed — the table is a '
  'single-row singleton (id = 1).';
