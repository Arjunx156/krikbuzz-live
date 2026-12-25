import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { newGuest } from '../src/auth/guest';
import { FanStore } from '../src/db/fans';
import { connectionConfig, createPool } from '../src/db/pool';
import { createTestDb } from './helpers';

const SUPABASE =
  'postgres://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';

describe('connectionConfig', () => {
  it('verifies Supabase against its own root certificate, whatever sslmode the URL asks for', () => {
    for (const url of [SUPABASE, `${SUPABASE}?sslmode=require`, `${SUPABASE}?sslmode=no-verify`]) {
      const config = connectionConfig(url);
      expect(config.connectionString).not.toContain('sslmode');
      expect(config.ssl).toEqual({ ca: expect.stringContaining('BEGIN CERTIFICATE') });
    }
  });

  it('leaves other databases alone, including lookalike hosts', () => {
    for (const host of ['localhost', 'supabase.com.evil.dev', 'notsupabase.com']) {
      expect(connectionConfig(`postgres://u:p@${host}:5432/db`)).toEqual({
        connectionString: `postgres://u:p@${host}:5432/db`,
      });
    }
  });
});

describe('database', () => {
  let db: Awaited<ReturnType<typeof createTestDb>>;
  let pool: pg.Pool;
  // stands in for Supabase's anon role, which is granted everything on public tables
  const outsider = `outsider_${randomBytes(4).toString('hex')}`;

  beforeAll(async () => {
    db = await createTestDb();
    pool = createPool(db.url);
    await pool.query(`create role ${outsider}`);
    await pool.query(`grant all on all tables in schema public to ${outsider}`);
    await pool.query(
      `insert into users (email, name, password_hash) values ('a@test.dev', 'A', 'secret-hash')`,
    );
  });
  afterAll(async () => {
    await pool.query(`drop owned by ${outsider}`);
    await pool.query(`drop role ${outsider}`);
    await pool.end();
    await db.drop();
  });

  it('takes the password from PGPASSWORD when the URL has none, as on Render', async () => {
    const url = new URL(db.url);
    const password = decodeURIComponent(url.password);
    url.password = '';
    const connect = async (value: string) => {
      vi.stubEnv('PGPASSWORD', value);
      const other = createPool(url.href);
      try {
        await other.query('select 1');
      } finally {
        await other.end();
        vi.unstubAllEnvs();
      }
    };
    await connect(password);
    await expect(connect('wrong')).rejects.toThrow('password authentication failed');
  });

  it('has row level security on every table', async () => {
    const { rows } = await pool.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
       where relkind = 'r' and relnamespace = 'public'::regnamespace`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(9);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });

  it('shows an outside role nothing, even with every grant', async () => {
    const client = await pool.connect();
    try {
      expect((await client.query('select * from users')).rowCount).toBe(1);
      await client.query(`set role ${outsider}`);
      expect((await client.query('select * from users')).rowCount).toBe(0);
      await expect(
        client.query(
          `insert into users (email, name, password_hash, role) values ('x@y.dev', 'X', 'h', 'admin')`,
        ),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await client.query('reset role');
      client.release();
    }
  });

  it('forgets old guests, chat and logs, and nothing else', async () => {
    const DAYS_OLD = `now() - $2::int * interval '1 day'`;
    const guest = async (age: number) => {
      const { rows } = await pool.query<{ id: string }>(
        `insert into users (email, created_at, name, password_hash)
         values ($1, ${DAYS_OLD}, 'Gully 11', 'guest') returning id`,
        [newGuest().email, age],
      );
      return rows[0]!.id;
    };
    const [oldGuest, guestId] = [await guest(9), await guest(7)];
    await pool.query(`update users set created_at = '2020-01-01' where email = 'a@test.dev'`);
    await pool.query(
      `insert into matches (id, title, status, team_a, team_b, batting_first)
       values ('demo', 'A v B', 'live', 'HAW', 'PAN', 'HAW')`,
    );
    const say = (text: string, age: number) =>
      pool.query(
        `insert into chat_messages (match_id, user_id, text, created_at)
         values ('demo', $1, $3, ${DAYS_OLD})`,
        [guestId, age, text],
      );
    const logAsk = (question: string, age: number) =>
      pool.query(
        `insert into ask_log (question, answer, refused, created_at)
         values ($1, 'yes', false, ${DAYS_OLD})`,
        [question, age],
      );
    await Promise.all([say('two days ago', 2), say('just now', 0)]);
    await Promise.all([logAsk('last month', 30), logAsk('last week', 7)]);

    await new FanStore(pool).cleanUp();
    const left = async (sql: string) =>
      (await pool.query({ text: sql, rowMode: 'array' })).rows.flat();
    const users = await left('select id from users');
    expect(users).toContain(guestId);
    expect(users).not.toContain(oldGuest);
    expect(await left(`select name from users where email = 'a@test.dev'`)).toEqual(['A']);
    expect(await left('select text from chat_messages')).toEqual(['just now']);
    expect(await left('select question from ask_log')).toEqual(['last week']);
  });

  it('gives up on a query that runs past two seconds', async () => {
    await expect(pool.query('select pg_sleep(5)')).rejects.toThrow(/statement timeout/);
  });
});
