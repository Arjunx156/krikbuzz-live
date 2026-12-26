import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newGuest } from '../src/auth/guest';
import { isAbusiveName } from '../src/chat/wordFilter';
import { ADMIN, createTestDb, range, startTestServer, until, type TestServer } from './helpers';

let db: Awaited<ReturnType<typeof createTestDb>>;
let server: TestServer;
let fan: string;
let admin: string;

beforeAll(async () => {
  db = await createTestDb();
  server = await startTestServer(db.url);
  fan = (await server.signupFan()).token;
  admin = await server.loginAdmin();
  await until(async () => (await demo()).lastSeq > 30);
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

const demo = async () => (await server.call('GET', '/api/matches')).body.matches[0];

describe('GET /api/health', () => {
  it('returns exactly { status: "ok" }', async () => {
    const res = await server.call('GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('has a deep check that covers the database and simulator', async () => {
    const res = await server.call('GET', '/api/health/deep');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok' });
  });
});

describe('POST /api/auth/signup', () => {
  const signup = (body: unknown) => server.call('POST', '/api/auth/signup', { body });

  it('returns 201 with a token and a fan, and no password hash', async () => {
    const res = await signup({ email: ' New@Test.dev ', password: 'longenough', name: 'Asha' });
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'new@test.dev',
      name: 'Asha',
      role: 'fan',
    });
  });

  it('rejects a taken email with 409, whatever its case', async () => {
    const body = { email: 'twice@test.dev', password: 'longenough', name: 'A' };
    expect((await signup(body)).status).toBe(201);
    const again = await signup({ ...body, email: 'TWICE@test.dev' });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('email_taken');
  });

  it('ignores an attempt to sign up as admin', async () => {
    const body = { email: 'sly@test.dev', password: 'longenough', name: 'Sly', role: 'admin' };
    expect((await signup(body)).body.user.role).toBe('fan');
  });

  it('answers 422 to an abusive name, which every fan would see', async () => {
    const res = await signup({ email: 'n@test.dev', password: 'longenough', name: 'f.u.c.k you' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('bad_name');
  });

  it.each(['win-big.com', 't.me/freebets', 'https://x.dev'])(
    'answers 422 to the name "%s", which is an advert',
    async (name) => {
      expect((await signup({ email: 'n@test.dev', password: 'longenough', name })).status).toBe(
        422,
      );
    },
  );

  it('drops characters nobody can see from a name', async () => {
    const name = ' As\u200Bha\u202E \u0000 Rao ';
    const res = await signup({ email: 'unseen@test.dev', password: 'longenough', name });
    expect(res.body.user.name).toBe('Asha Rao');
  });

  const good = { email: 'a@b.dev', password: 'longenough', name: 'A' };
  it.each([
    ['a bad email', { ...good, email: 'nope' }, 'email'],
    ['a short password', { ...good, password: 'short' }, 'password'],
    ['a password bcrypt would cut short', { ...good, password: 'क'.repeat(25) }, 'password'],
    ['a blank name', { ...good, name: '  ' }, 'name'],
    ['an invisible name', { ...good, name: '\u3164\u200D' }, 'name'],
  ])('rejects %s with 400 and names the field', async (_, body, field) => {
    const res = await signup(body);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'bad_request', field });
  });
});

describe('POST /api/auth/login', () => {
  const login = (body: unknown) => server.call('POST', '/api/auth/login', { body });

  it('returns 200 with a token and user', async () => {
    const res = await login(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: ADMIN.email, role: 'admin' });
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const wrongPassword = await login({ ...ADMIN, password: 'not-the-password' });
    const unknownEmail = await login({ email: 'ghost@test.dev', password: 'whatever-it-is' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error).toBe('invalid_credentials');
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });
});

describe('POST /api/auth/guest', () => {
  const guest = () => server.call('POST', '/api/auth/guest');

  it('hands out a fan with a cricket name, ready to play', async () => {
    const res = await guest();
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'fan' });
    expect(res.body.user.name).toMatch(/^[A-Z][A-Za-z ]+ \d\d$/);
    const token = res.body.token as string;
    const body = { text: 'What a shot' };
    const said = await server.call('POST', '/api/matches/demo/chat', { token, body });
    expect(said.status).toBe(201);
    expect(said.body.message.name).toBe(res.body.user.name);
    expect((await server.call('POST', '/api/matches/demo/simulate', { token })).status).toBe(403);
  });

  it('gives an account no password can open', async () => {
    const { email } = (await guest()).body.user;
    const body = { email, password: 'guest' };
    expect((await server.call('POST', '/api/auth/login', { body })).status).toBe(401);
  });

  it('never makes up a name the chat filter would refuse', () => {
    for (let i = 0; i < 500; i += 1) expect(isAbusiveName(newGuest().name)).toBe(false);
  });
});

describe('GET /api/matches', () => {
  it('lists the live demo with a full score', async () => {
    const match = await demo();
    expect(match).toMatchObject({
      id: 'demo',
      status: 'live',
      teams: { a: expect.any(String), b: expect.any(String) },
      score: {
        runs: expect.any(Number),
        wickets: expect.any(Number),
        overs: expect.stringMatching(/^\d+\.[0-5]$/),
        runRate: expect.any(Number),
      },
      lastSeq: expect.any(Number),
      ballMs: expect.any(Number),
      paused: false,
    });
    expect(match.firstInnings === null).toBe(match.innings === 1);
  });
});

describe('GET /api/matches/:id/balls', () => {
  const balls = (query: string) => server.call('GET', `/api/matches/demo/balls${query}`);

  it('returns every ball after since, ascending, with no gaps', async () => {
    const { lastSeq } = await demo();
    const res = await balls('?since=10');
    expect(res.status).toBe(200);
    const seqs = res.body.balls.map((b: { seq: number }) => b.seq);
    expect(seqs[0]).toBe(11);
    expect(seqs.at(-1)).toBeGreaterThanOrEqual(lastSeq);
    expect(seqs).toEqual(range(11, seqs.at(-1)));
  });

  it('starts from the first ball when since is left out', async () => {
    expect((await balls('')).body.balls[0].seq).toBe(1);
  });

  it('returns an empty list when nothing is newer', async () => {
    expect((await balls('?since=999999999')).body).toEqual({ balls: [] });
  });

  it.each(['-1', 'abc', '1.5', ''])('rejects since=%s with 400', async (since) => {
    const res = await balls(`?since=${since}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('bad_since');
  });

  it('returns 404 for an unknown match', async () => {
    const res = await server.call('GET', '/api/matches/nope/balls');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('match_not_found');
  });

  it('has every documented field on a ball', async () => {
    const [ball] = (await balls('?since=0')).body.balls;
    expect(Object.keys(ball).sort()).toEqual(
      [
        'type seq matchId instance innings over ballInOver display battingTeam bowlingTeam',
        'batter nonStriker bowler runsBat extra isLegal isFreeHit wicket shot score event',
        'commentary commentarySource sentAt',
      ]
        .join(' ')
        .split(' ')
        .sort(),
    );
  });
});

describe('a body that is too big', () => {
  it('is 413, and the connection stays open for the rest of it', async () => {
    const response = await fetch(`http://127.0.0.1:${server.port}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a'.repeat(300_000) }),
    });
    expect(response.status).toBe(413);
    expect(response.headers.get('connection')).not.toBe('close');
  });
});

describe('zipping', () => {
  const get = (path: string, encoding: string) =>
    fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { 'accept-encoding': encoding } });

  it('sends big answers at a fraction of their size, to those who can unzip them', async () => {
    const path = '/api/matches/demo/balls?since=0';
    const zipped = await get(path, 'gzip, br');
    const plain = await get(path, 'identity');
    expect(zipped.headers.get('content-encoding')).toBe('gzip');
    expect(plain.headers.get('content-encoding')).toBeNull();
    for (const { headers } of [zipped, plain]) {
      expect(headers.get('vary')).toContain('Accept-Encoding');
    }
    const size = Number(zipped.headers.get('content-length'));
    const [{ balls }, text] = [(await zipped.json()) as any, await plain.text()];
    expect(balls[0]).toEqual(JSON.parse(text).balls[0]);
    expect(size).toBeLessThan(text.length / 5);
  });

  it('leaves small ones alone', async () => {
    const health = await get('/api/health', 'gzip');
    expect(health.headers.get('content-encoding')).toBeNull();
    expect(await health.json()).toEqual({ status: 'ok' });
  });
});

describe('GET /api/matches/:id/snapshot', () => {
  it('has the match, all its balls and the highlights, zipped or not', async () => {
    const zipped = await server.call('GET', '/api/matches/demo/snapshot');
    expect(zipped.status).toBe(200);
    const plain = await fetch(`http://127.0.0.1:${server.port}/api/matches/demo/snapshot`, {
      headers: { 'accept-encoding': 'identity' },
    });
    expect(plain.headers.get('content-encoding')).toBeNull();
    for (const { match, squads, balls, highlights } of [zipped.body, (await plain.json()) as any]) {
      const { battingTeam, batter } = balls.at(-1);
      expect(squads[battingTeam]).toHaveLength(11);
      expect(squads[battingTeam]).toContain(batter);
      const seqs = balls.map((ball: { seq: number }) => ball.seq);
      expect(seqs).toEqual(range(seqs[0], match.lastSeq));
      expect(balls.at(-1).score).toEqual(match.score);
      const older = balls.filter((b: { instance: number }) => b.instance !== match.instance);
      expect(older.length).toBeLessThanOrEqual(12);
      expect(highlights).toEqual(expect.any(Array));
    }
  });

  it('is 404 for an unknown match', async () => {
    expect((await server.call('GET', '/api/matches/nope/snapshot')).status).toBe(404);
  });
});

describe('POST /api/matches/:id/simulate', () => {
  const simulate = (token?: string, body?: unknown) =>
    server.call('POST', '/api/matches/demo/simulate', { token, body });

  it('is 401 without a token or with a bad one, even if the body is also bad', async () => {
    expect((await simulate()).status).toBe(401);
    expect((await simulate(undefined, { action: 'nonsense' })).status).toBe(401);
    expect((await simulate('not.a.token')).status).toBe(401);
  });

  it('is 403 for a fan', async () => {
    const res = await simulate(fan, { action: 'pause' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('forbidden');
  });

  it('is 200 for an admin, with or without a body', async () => {
    for (const body of [undefined, {}, { action: 'resume' }]) {
      const res = await simulate(admin, body);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ ok: true, state: { status: 'live', paused: false } });
    }
  });

  it('is 400 for an unknown action', async () => {
    expect((await simulate(admin, { action: 'nonsense' })).status).toBe(400);
  });

  it('refuses a speed slower than the contest allows', async () => {
    expect((await simulate(admin, { action: 'speed', ballMs: 3001 })).status).toBe(400);
  });

  it('pauses and resumes', async () => {
    expect((await simulate(admin, { action: 'pause' })).body.state.paused).toBe(true);
    // the admin page asks here, so it still knows after a reload
    expect((await demo()).paused).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 100)); // let a ball in flight land
    const before = (await demo()).lastSeq;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await demo()).lastSeq).toBe(before);
    await simulate(admin, { action: 'resume' });
    await until(async () => (await demo()).lastSeq > before + 2);
  });

  it('forces the next ball', async () => {
    const { lastSeq } = await demo();
    await simulate(admin, { action: 'inject', event: 'six' });
    await until(async () => {
      const res = await server.call('GET', `/api/matches/demo/balls?since=${lastSeq}`);
      return res.body.balls.slice(0, 3).some((b: { event: string }) => b.event === 'six');
    });
  });

  it('restarts into a new instance without resetting seq', async () => {
    const before = await demo();
    await simulate(admin, { action: 'restart' });
    await until(async () => (await demo()).instance === before.instance + 1);
    expect((await demo()).lastSeq).toBeGreaterThanOrEqual(before.lastSeq);
  });

  it('starts a second match that shows up in the list', async () => {
    const path = '/api/matches/second/simulate';
    const res = await server.call('POST', path, { token: admin, body: { action: 'start' } });
    expect(res.status).toBe(200);
    const { matches } = (await server.call('GET', '/api/matches')).body;
    expect(matches.map((m: { id: string }) => m.id)).toEqual(['demo', 'second']);
  });

  it('starts a match once, however many ask for it at the same moment', async () => {
    const start = () =>
      server.call('POST', '/api/matches/twice/simulate', {
        token: admin,
        body: { action: 'start' },
      });
    const replies = await Promise.all([start(), start()]);
    expect(replies.map((res) => res.status)).toEqual([200, 200]);
    const watcher = server.connect('matchId=twice&since=0');
    await watcher.until(() => watcher.balls.length >= 12);
    expect(watcher.seqs).toEqual(range(1, watcher.seqs.length));
    await watcher.close();
  });

  it('takes a match away, but never the demo', async () => {
    const remove = (id: string) =>
      server.call('POST', `/api/matches/${id}/simulate`, {
        token: admin,
        body: { action: 'remove' },
      });
    const watcher = server.connect('matchId=twice');
    await watcher.until(() => watcher.balls.length >= 1);
    expect((await remove('twice')).status).toBe(200);
    expect((await watcher.closed).code).toBe(4004);
    expect((await server.call('GET', '/api/matches/twice/balls')).status).toBe(404);
    expect((await remove('demo')).status).toBe(409);
  });

  it('lets nobody force ball after ball', async () => {
    const statuses = [];
    for (let i = 0; i < 7; i += 1) {
      statuses.push((await simulate(admin, { action: 'inject', event: 'wicket' })).status);
    }
    expect(statuses.at(-1)).toBe(429);
    expect(statuses[0]).toBe(200);
  });

  it('is 404 for other actions on an unknown match', async () => {
    const path = '/api/matches/nope/simulate';
    const res = await server.call('POST', path, { token: admin, body: { action: 'pause' } });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/status', () => {
  it('reports simulator, socket and database numbers', async () => {
    const res = await server.call('GET', '/api/status');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      sim: { status: 'live' },
      ws: { connected: expect.any(Number) },
      db: { insertMs: { p50: expect.any(Number) } },
    });
  });
});

describe('errors', () => {
  it('uses the same shape for unknown paths and broken JSON', async () => {
    const missing = await server.call('GET', '/api/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('not_found');

    const broken = await fetch(`http://127.0.0.1:${server.port}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":',
    });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ error: 'bad_request' });
  });
});

describe('auth rate limit', () => {
  it('returns 429 after too many logins from one address', async () => {
    const strict = await startTestServer(db.url, {
      AUTH_ATTEMPTS_PER_MIN: '3',
      SIM_AUTOSTART: 'false',
    });
    const attempt = () => strict.call('POST', '/api/auth/login', { body: ADMIN });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await attempt()).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect((await attempt()).body.error).toBe('rate_limited');
    await strict.close();
  });
});
