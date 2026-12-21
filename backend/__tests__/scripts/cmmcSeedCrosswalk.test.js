'use strict';

// Regression test for issue #957: the CMMC seed crosswalk for AC.L2-3.1.7
// must target NIST 800-171 Rev 3 03.01.07 ("Least Privilege – Privileged
// Functions"), not 03.01.05 ("Least Privilege").
//
// Static (no database): seed-frameworks.js executes its seed on require, so
// the test reads the file text and asserts on the mappingPairs row, and reads
// migration 174 (Pro migration 202) and asserts it corrects the same pair idempotently. No test
// file covered the seed crosswalk or migrations before this one.

const fs = require('fs');
const path = require('path');

const seedPath = path.join(__dirname, '..', '..', 'scripts', 'seed-frameworks.js');
const migrationPath = path.join(
  __dirname,
  '..',
  '..',
  'migrations',
  '174_cmmc_seed_crosswalk_3_1_7.sql'
);

describe('CMMC seed crosswalk for AC.L2-3.1.7 (#957)', () => {
  test('seed maps AC.L2-3.1.7 to 03.01.07 exactly once', () => {
    const seed = fs.readFileSync(seedPath, 'utf8');
    const rows = seed.match(
      /\['AC\.L2-3\.1\.7',\s*'cmmc_2\.0',\s*'([^']+)',\s*'nist_800_171',\s*\d+\]/g
    ) || [];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("'03.01.07'");
  });

  test('seed does not map AC.L2-3.1.7 to 03.01.05 anywhere', () => {
    const seed = fs.readFileSync(seedPath, 'utf8');
    expect(seed).not.toMatch(/\['AC\.L2-3\.1\.7',\s*'cmmc_2\.0',\s*'03\.01\.05'/);
  });

  test('migration 174 (Pro migration 202) corrects the same pair idempotently', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toMatch(/UPDATE control_mappings/);
    expect(sql).toMatch(/AC\.L2-3\.1\.7/);
    expect(sql).toMatch(/03\.01\.05/);
    expect(sql).toMatch(/03\.01\.07/);
    // Idempotency guard: never create a duplicate corrected row.
    expect(sql).toMatch(/NOT EXISTS/);
    // Correction only: no delete, no insert, no other table touched.
    expect(sql).not.toMatch(/DELETE FROM/i);
    expect(sql).not.toMatch(/INSERT INTO/i);
  });
});
