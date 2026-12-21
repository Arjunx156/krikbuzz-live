import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { connectionConfig } from './pool';

// Run from apps/server. A plain client, because migrations may outlast the pool's 2 s timeout.
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const client = new pg.Client(connectionConfig(url));
await client.connect();
try {
  await migrate(drizzle(client), { migrationsFolder: 'src/db/migrations' });
  console.log('migrations applied');
} finally {
  await client.end();
}
