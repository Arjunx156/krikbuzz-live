import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

// Postgres sends bigint as a string. Our seq values stay far below 2^53, so numbers are safe.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({
    connectionString,
    max: 8,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    statement_timeout: 2_000,
  });
}

/** A sleeping database can take a few seconds to wake, so the first connection gets retries. */
export async function waitForDb(pool: pg.Pool, attempts = 10): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query('select 1');
      return;
    } catch (err) {
      if (attempt === attempts) throw err;
      await sleep(Math.min(500 * 2 ** (attempt - 1), 5_000));
    }
  }
}
