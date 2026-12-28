// @tier: community
'use strict';

/**
 * Encrypts webhook_subscriptions.signing_secret values stored as plaintext
 * before encryption at rest was added. Idempotent and safe to re-run.
 *
 *   npm run backfill:webhook-secrets -- --dry-run
 *   npm run backfill:webhook-secrets
 *
 * Run with the same ENCRYPTION_KEY as the API server, after every server
 * instance runs a version that decrypts on delivery.
 */

const pool = require('../src/config/database'); // also loads .env
const { encrypt, decrypt, isEncrypted } = require('../src/utils/encrypt');

async function backfillWebhookSecrets(db, { dryRun = false } = {}) {
  // Without this, encrypt() falls back to the public development key.
  if (!process.env.ENCRYPTION_KEY) {
    throw new Error('ENCRYPTION_KEY must be set to the same value the API server uses');
  }

  const { rows } = await db.query(
    `SELECT id, signing_secret
     FROM webhook_subscriptions
     WHERE signing_secret IS NOT NULL AND signing_secret <> ''`
  );

  // Check the key against every already-encrypted row before writing anything:
  // encrypting with a different key than the server's would break signing.
  for (const row of rows.filter((r) => isEncrypted(r.signing_secret))) {
    try {
      decrypt(row.signing_secret);
    } catch (_err) {
      throw new Error(`Subscription ${row.id} cannot be decrypted with this ENCRYPTION_KEY; nothing was changed`);
    }
  }

  const plaintext = rows.filter((r) => !isEncrypted(r.signing_secret));
  const summary = { scanned: rows.length, plaintext: plaintext.length, encrypted: 0, skipped: 0 };
  if (dryRun) return summary;

  for (const row of plaintext) {
    // Matching on the old value leaves a concurrently rotated secret alone.
    const result = await db.query(
      `UPDATE webhook_subscriptions
       SET signing_secret = $3
       WHERE id = $1 AND signing_secret = $2`,
      [row.id, row.signing_secret, encrypt(row.signing_secret)]
    );
    if (result.rowCount === 1) summary.encrypted += 1;
    else summary.skipped += 1;
  }

  return summary;
}

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  backfillWebhookSecrets(pool, { dryRun })
    .then((summary) => console.log(dryRun ? 'Dry run:' : 'Backfill complete:', JSON.stringify(summary)))
    .catch((error) => {
      console.error('Webhook secret backfill failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { backfillWebhookSecrets };
