'use strict';

const pool = require('../config/database');
const { log } = require('./logger');

const columnPresenceCache = new Map();

function getCacheKey(tableName, columnName) {
  return `${tableName}:${columnName}`;
}

async function hasPublicColumn(tableName, columnName) {
  const cacheKey = getCacheKey(tableName, columnName);
  if (columnPresenceCache.has(cacheKey)) {
    return columnPresenceCache.get(cacheKey);
  }

  try {
    const result = await pool.query(
      `SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = $1
         AND column_name = $2
       LIMIT 1`,
      [tableName, columnName]
    );

    const present = result.rows.length > 0;
    columnPresenceCache.set(cacheKey, present);
    return present;
  } catch (_error) {
    // Unavailable metadata is not a confirmed absent column. Callers must fail
    // closed, and the next request must be able to retry without a restart.
    const code = typeof _error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(_error.code)
      ? _error.code : 'unknown';
    log('error', 'schema.probe_unavailable', { table: tableName, column: columnName, code });
    const error = new Error('Database schema check unavailable');
    error.code = 'SCHEMA_CHECK_UNAVAILABLE';
    throw error;
  }
}

module.exports = {
  hasPublicColumn
};
