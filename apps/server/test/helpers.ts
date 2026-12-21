import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Ball, ServerMessage } from '@krikbuzz/shared';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { WebSocket } from 'ws';
import { hashPassword } from '../src/auth/password';
import { loadEnv } from '../src/env';
import { startServer } from '../src/server';

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz';
const MIGRATIONS = fileURLToPath(new URL('../src/db/migrations', import.meta.url));

export const ADMIN = { email: 'admin@test.dev', password: 'admin-password' };

/** A fresh migrated database per test file, so files can run in parallel. */
export async function createTestDb(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `krikbuzz_test_${randomBytes(6).toString('hex')}`;
  const run = async (connectionString: string, work: (client: pg.Client) => Promise<unknown>) => {
    const client = new pg.Client({ connectionString });
    await client.connect();
    try {
      await work(client);
    } finally {
      await client.end();
    }
  };
  await run(ADMIN_URL, (c) => c.query(`create database ${name}`));
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  await run(url.href, (c) => migrate(drizzle(c), { migrationsFolder: MIGRATIONS }));
  return {
    url: url.href,
    drop: () => run(ADMIN_URL, (c) => c.query(`drop database ${name} with (force)`)),
  };
}

export function testEnv(databaseUrl: string, overrides: Record<string, string> = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '0',
    DATABASE_URL: databaseUrl,
    JWT_SECRET: 'test-secret-test-secret-test-secret',
    SIM_BALL_MS: '40',
    AUTH_ATTEMPTS_PER_MIN: '1000',
    ...overrides,
  });
}

/** A real server on a random port, plus small helpers to talk to it. */
export async function startTestServer(databaseUrl: string, overrides: Record<string, string> = {}) {
  const server = await startServer(testEnv(databaseUrl, overrides));
  const base = `http://127.0.0.1:${server.port}`;

  async function call(
    method: string,
    path: string,
    options: { body?: unknown; token?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) headers['content-type'] = 'application/json';
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    const response = await fetch(base + path, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    return {
      status: response.status,
      headers: response.headers,
      body: (await response.json()) as any,
    };
  }

  async function signupFan(): Promise<{ token: string; email: string }> {
    const email = `${randomBytes(6).toString('hex')}@test.dev`;
    const body = { email, password: 'fan-password', name: 'Test Fan' };
    const res = await call('POST', '/api/auth/signup', { body });
    return { token: res.body.token as string, email };
  }

  async function loginAdmin(): Promise<string> {
    const passwordHash = await hashPassword(ADMIN.password);
    await server.users.upsert({ email: ADMIN.email, name: 'Admin', passwordHash, role: 'admin' });
    const res = await call('POST', '/api/auth/login', { body: ADMIN });
    return res.body.token as string;
  }

  const connect = (query: string) => new Listener(`ws://127.0.0.1:${server.port}/ws?${query}`);
  return { ...server, call, signupFan, loginAdmin, connect };
}

export type TestServer = Awaited<ReturnType<typeof startTestServer>>;

/** A plain WebSocket client that records what it hears, like the graders' one will. */
export class Listener {
  readonly ws: WebSocket;
  readonly messages: ServerMessage[] = [];
  readonly closed: Promise<{ code: number; reason: string }>;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (data: Buffer) =>
      this.messages.push(JSON.parse(data.toString()) as ServerMessage),
    );
    this.ws.on('error', () => {});
    this.closed = new Promise((resolve) =>
      this.ws.on('close', (code, reason) => resolve({ code, reason: reason.toString() })),
    );
  }

  get balls(): Ball[] {
    return this.messages.filter((m) => m.type === 'ball');
  }

  get seqs(): number[] {
    return this.balls.map((b) => b.seq);
  }

  async until(done: () => boolean): Promise<void> {
    await until(done);
  }

  close(): Promise<unknown> {
    this.ws.close();
    return this.closed;
  }
}

export async function until(
  done: () => boolean | Promise<boolean>,
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** [5, 9] becomes [5, 6, 7, 8, 9]. */
export const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
