import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { SUPABASE_ROOT_CA } from './supabaseCa';

// Postgres sends bigint as a string. Our seq values stay far below 2^53, so numbers are safe.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Connection settings for a database URL, with a verified TLS connection to Supabase. */
export function connectionConfig(databaseUrl: string): pg.ClientConfig {
  const url = new URL(databaseUrl);
  if (!/\.supabase\.(com|co)$/.test(url.hostname)) return { connectionString: databaseUrl };
  // an sslmode in the URL would override the certificate below
  url.searchParams.delete('sslmode');
  return { connectionString: url.href, ssl: { ca: SUPABASE_ROOT_CA } };
}

export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({
    ...connectionConfig(databaseUrl),
    // Supabase's free pooler shares a small number of connections between everyone, and two
    // servers overlap during a deploy, so each has to leave room for the other
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    // set by query, because a pooler may ignore it as a connection option
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- pg-pool waits for it, its types lag
    onConnect: async (client) => {
      await client.query('set statement_timeout = 2000');
    },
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
