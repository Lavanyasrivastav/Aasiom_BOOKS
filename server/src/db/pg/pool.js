import pg from 'pg';
import { migratePg } from './migrate.js';

// bigint (int8) comes back as a number: all timestamps and sizes here are well inside the safe range.
pg.types.setTypeParser(20, (v) => Number(v));

/** Creates the PostgreSQL pool and applies pending migrations. Throws if the database is unreachable. */
export async function createPgPool({ connectionString, ssl = false, max = 10 }) {
  const pool = new pg.Pool({ connectionString, max, ssl: ssl ? { rejectUnauthorized: true } : undefined, idleTimeoutMillis: 30000 });
  const client = await pool.connect();
  try { await migratePg(client); } finally { client.release(); }
  return pool;
}

/** Runs fn with one client inside BEGIN/COMMIT; rolls back on any error. */
export async function withTx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
