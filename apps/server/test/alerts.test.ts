import { createECDH, randomBytes } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateRequestDetails, sendNotification } from 'web-push';
import { createPool } from '../src/db/pool';
import { Subscriptions, type Subscription } from '../src/db/subscriptions';
import { Metrics } from '../src/metrics/metrics';
import { optionsFor, WicketAlerts, type Notice } from '../src/push/alerts';
import { pushKeys } from '../src/push/keys';
import type { Hub } from '../src/realtime/hub';
import { createTestDb, startTestServer, type TestServer } from './helpers';
import { bowlMatch } from './match';

// no test may write to a real push service, but the rest of the library stays real
vi.mock('web-push', async (original) => ({ ...(await original()), sendNotification: vi.fn() }));
const post = vi.mocked(sendNotification);
const sent = () =>
  post.mock.calls.map(([to, notice]) => ({
    to: to.endpoint,
    ...(JSON.parse(notice as string) as Notice),
  }));
const refuse = (statusCode: number) =>
  post.mockRejectedValueOnce(Object.assign(new Error('no'), { statusCode }));

const browser = (name: string): Subscription => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
});

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db.drop();
});
beforeEach(() => {
  post.mockReset();
});

describe('pushKeys', () => {
  it('is a valid pair, always the same for one secret', () => {
    const keys = pushKeys('a secret');
    expect(keys).toEqual(pushKeys('a secret'));
    expect(keys).not.toEqual(pushKeys('another secret'));
    const key = Buffer.from(keys.publicKey, 'base64url');
    expect([key.length, key[0]]).toEqual([65, 4]); // an uncompressed P-256 point
  });

  it('signs a notice the way the push library wants it', () => {
    const { endpoint } = browser('real');
    const p256dh = createECDH('prime256v1').generateKeys('base64url');
    const to = { endpoint, keys: { p256dh, auth: randomBytes(16).toString('base64url') } };
    const { headers, body } = generateRequestDetails(to, 'hello', optionsFor(pushKeys('s')));
    expect(headers).toMatchObject({ TTL: 60, Urgency: 'high' });
    expect(headers.Authorization).toContain(`k=${pushKeys('s').publicKey}`);
    expect(body.length).toBeGreaterThan(80); // encrypted, so longer than what went in
  });
});

describe('WicketAlerts', () => {
  const balls = bowlMatch(7);
  const wickets = balls.filter((ball) => ball.wicket);
  const chase = balls.find((ball) => ball.innings === 2)!;
  let pool: pg.Pool;
  let alerts: WicketAlerts;
  let metrics: Metrics;

  beforeAll(() => {
    pool = createPool(db.url);
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await pool.query('delete from push_subscriptions');
    metrics = new Metrics();
    const hub = { recentBalls: () => balls } as unknown as Hub;
    const log = { warn: vi.fn() } as unknown as FastifyBaseLogger;
    alerts = new WicketAlerts(pushKeys('s'), new Subscriptions(pool), hub, metrics, log);
  });
  const listed = async () =>
    (await pool.query('select endpoint from push_subscriptions')).rows.map((r) => r.endpoint);

  it('sends a first notice at once, so a fan knows it works', async () => {
    expect(await alerts.start('demo', balls[0], browser('a'))).toBe(1);
    expect(sent()).toMatchObject([
      {
        title: 'Wicket alerts are on',
        body: 'You will hear about the wickets until this match ends.',
      },
    ]);
    expect(metrics.push).toEqual({ sent: 1, failed: 0 });
  });

  it('is not on when the push service says no', async () => {
    refuse(500);
    expect(await alerts.start('demo', balls[0], browser('a'))).toBeNull();
    expect(await listed()).toEqual([]);
  });

  it('says who is out, how, and where that leaves the match', async () => {
    await alerts.start('demo', balls[0], browser('a'));
    post.mockClear();
    const wicket = wickets.find((ball) => ball.innings === 1)!;
    await alerts.afterBall(balls.find((ball) => !ball.wicket)!);
    await alerts.afterBall(wicket);
    const [notice] = sent();
    expect(sent()).toHaveLength(1);
    expect(notice!.title).toMatch(/^[A-Z]\w+ is out for \d+$/);
    expect(notice!.body).toContain(
      `${wicket.score.runs}/1 after ${Number(wicket.score.overs)} overs.`,
    );
    expect(notice!.url).toBe('/match/demo');
  });

  it('counts what is needed in a chase', async () => {
    await alerts.start('demo', chase, browser('a'));
    post.mockClear();
    const wicket = wickets.find((ball) => ball.innings === 2)!;
    await alerts.afterBall(wicket);
    const { target, runs, ballsLeft } = wicket.score;
    expect(sent()[0]!.body).toContain(`They need ${target! - runs} runs from ${ballsLeft} balls.`);
  });

  it('sends one a minute at most, however fast they fall', async () => {
    await alerts.start('demo', balls[0], browser('a'));
    post.mockClear();
    await Promise.all(wickets.slice(0, 3).map((ball) => alerts.afterBall(ball)));
    expect(post).toHaveBeenCalledTimes(1);
    await pool.query(`update push_subscriptions set last_sent_at = now() - interval '61 seconds'`);
    await alerts.afterBall(wickets[3]!);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('ends with the result, and the browser comes off the list', async () => {
    await alerts.start('demo', balls[0], browser('this match'));
    expect(await alerts.start('demo', chase, browser('the next too'))).toBe(2);
    post.mockClear();
    await alerts.afterBall(balls.at(-1)!);
    expect(sent()).toMatchObject([
      { to: browser('this match').endpoint, title: expect.stringMatching(/ won by | tied/) },
    ]);
    expect(await listed()).toEqual([browser('the next too').endpoint]);
  });

  it('drops a browser that is gone, and keeps one whose push service is having a bad day', async () => {
    await alerts.start('demo', balls[0], browser('a'));
    refuse(500);
    await alerts.afterBall(wickets[0]!);
    expect(await listed()).toHaveLength(1);
    await pool.query('update push_subscriptions set last_sent_at = null');
    refuse(410);
    await alerts.afterBall(wickets[1]!);
    expect(await listed()).toEqual([]);
    expect(metrics.push).toEqual({ sent: 1, failed: 2 });
  });
});

describe('/api/push', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer(db.url);
  });
  afterAll(() => server.close());
  const subscribe = (subscription: unknown, matchId = 'demo') =>
    server.call('POST', '/api/push/subscribe', { body: { matchId, subscription } });

  it('hands out the public key, never the private one', async () => {
    const { status, body } = await server.call('GET', '/api/push/key');
    expect(status).toBe(200);
    expect(body).toEqual({ key: pushKeys('test-secret-test-secret-test-secret').publicKey });
  });

  it('takes a browser on and off the list, without a login', async () => {
    expect(await subscribe(browser('b'))).toMatchObject({
      status: 201,
      body: { untilInstance: expect.any(Number) as number },
    });
    const { endpoint } = browser('b');
    const off = await server.call('DELETE', '/api/push/subscribe', { body: { endpoint } });
    expect(off.status).toBe(200);
  });

  it.each([
    'https://evil.dev/fcm.googleapis.com/',
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.dev/x',
    'https://fcm.googleapis.com@evil.dev/x',
    'https://localhost:5432/',
  ])('refuses to send anything to %s', async (endpoint) => {
    expect((await subscribe({ ...browser('c'), endpoint })).status).toBe(400);
    expect(post).not.toHaveBeenCalled();
  });

  it('answers 404 to an unknown match and 422 when the push service says no', async () => {
    expect((await subscribe(browser('d'), 'nope')).status).toBe(404);
    refuse(404);
    const res = await subscribe(browser('d'));
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('push_failed');
  });
});
