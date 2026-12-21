#!/usr/bin/env node
// @tier: community
/**
 * Loads the CMMC 2.0 Level 2 assessment objectives (SP 800-171A) into cmmc_objectives from
 * scripts/lib/frameworks/cmmc_objectives.js. Idempotent: re-running updates text in place and
 * leaves existing rows alone. Objectives that no longer appear in the source are not deleted here,
 * because assessment responses may already point at them.
 *
 * Usage: node scripts/seed-cmmc-objectives.js
 */
require('dotenv').config({ quiet: true });
const pool = require('../src/config/database');
const data = require('./lib/frameworks/cmmc_objectives');

const FRAMEWORK_CODE = 'cmmc_2.0';

async function seed(db = pool) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    let count = 0;
    for (const objective of data.objectives) {
      await client.query(
        `INSERT INTO cmmc_objectives
           (framework_code, practice_id, requirement_id, objective_label, objective_text, sort_order, source_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (framework_code, practice_id, objective_label) DO UPDATE SET
           requirement_id = EXCLUDED.requirement_id,
           objective_text = EXCLUDED.objective_text,
           sort_order = EXCLUDED.sort_order,
           source_version = EXCLUDED.source_version,
           updated_at = NOW()`,
        [FRAMEWORK_CODE, objective.practice, objective.requirement, objective.label, objective.text, objective.order, data.sourceCatalogVersion]
      );
      count += 1;
    }
    await client.query('COMMIT');
    return count;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seed()
    .then((count) => { console.log(`Seeded ${count} CMMC objectives.`); return pool.end(); })
    .catch((error) => { console.error(`CMMC objective seed failed: ${error.message}`); process.exit(1); });
}

module.exports = { seed };
