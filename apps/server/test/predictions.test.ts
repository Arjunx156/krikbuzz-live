import { bucketOf, pointsFor, totalRuns, type Bucket } from '@krikbuzz/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, startTestServer, until, type TestServer } from './helpers';

let db: Awaited<ReturnType<typeof createTestDb>>;
let server: TestServer;
let admin: string;

beforeAll(async () => {
  db = await createTestDb();
  server = await startTestServer(db.url);
  admin = await server.loginAdmin();
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

const PATH = '/api/matches/demo/predictions';
const control = (action: string) =>
  server.call('POST', '/api/matches/demo/simulate', { token: admin, body: { action } });
const demo = async () => (await server.call('GET', '/api/matches')).body.matches[0];
const predict = (token: string | undefined, body: unknown) =>
  server.call('POST', PATH, { token, body });
const mine = async (token: string) =>
  (await server.call('GET', PATH, { token })).body.predictions as {
    instance: number;
    innings: number;
    over: number;
    bucket: Bucket;
    points: number | null;
  }[];

/** Holds the match in the middle of an innings, so the open over cannot change under a test. */
async function holdMidInnings(): Promise<{ innings: 1 | 2; over: number }> {
  await until(async () => {
    const { predictionWindow } = await demo();
    if (predictionWindow.over < 2 || predictionWindow.over > 15) return false;
    await control('pause');
    await new Promise((resolve) => setTimeout(resolve, 60)); // let a ball in flight land
    if ((await demo()).predictionWindow.over >= 2) return true;
    await control('resume');
    return false;
  });
  const { innings, over } = (await demo()).predictionWindow;
  return { innings, over };
}

describe('POST /api/matches/:id/predictions', () => {
  let open: { innings: 1 | 2; over: number };
  let fan: string;
  beforeEach(async () => {
    fan = (await server.signupFan()).token;
    open = await holdMidInnings();
    return async () => {
      await control('resume');
    };
  });

  it('takes one call for the open over', async () => {
    const res = await predict(fan, { ...open, bucket: '6-10' });
    expect(res.status).toBe(201);
    expect(res.body.prediction).toMatchObject({
      id: expect.any(Number),
      matchId: 'demo',
      ...open,
      bucket: '6-10',
      points: null,
    });
    const again = await predict(fan, { ...open, bucket: '0-5' });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('already_predicted');
    expect(await mine(fan)).toHaveLength(1);
  });

  it('takes only one of two calls sent at the same moment', async () => {
    const both = await Promise.all([
      predict(fan, { ...open, bucket: '0-5' }),
      predict(fan, { ...open, bucket: '11+' }),
    ]);
    expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
  });

  it('is 423 for an over that has started', async () => {
    const res = await predict(fan, { ...open, over: open.over - 1, bucket: '6-10' });
    expect(res.status).toBe(423);
    expect(res.body.error).toBe('locked');
  });

  it('is 409 for an over that is not open yet, and says which one is', async () => {
    const res = await predict(fan, { ...open, over: open.over + 1, bucket: '6-10' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'not_open', openWindow: open });
  });

  it('lets the database refuse a call that loses the race with the first ball', async () => {
    const { instance } = await demo();
    const started = { instance, innings: open.innings, over: open.over - 1 };
    const { fans, users } = server;
    const user = await users.create({ email: 'late@test.dev', name: 'Late', passwordHash: 'x' });
    expect(await fans.addPrediction('demo', started, user!.id, '0-5')).toBe('over_started');
  });

  it('is 401 without a token and 400 for a bad body', async () => {
    expect((await predict(undefined, { ...open, bucket: '6-10' })).status).toBe(401);
    for (const bad of [
      { bucket: '7-8' },
      { over: 20 },
      { over: '3' },
      { innings: 3 },
      { bucket: undefined },
    ]) {
      const res = await predict(fan, { ...open, bucket: '6-10', ...bad });
      expect(res.status).toBe(400);
      expect(res.body.field).toBe(Object.keys(bad)[0]);
    }
  });
});

describe('scoring', () => {
  it('pays out when the over ends, and updates the leaderboard for everyone', async () => {
    const picks: Bucket[] = ['0-5', '6-10', '11+'];
    const fans = await Promise.all(picks.map(async () => (await server.signupFan()).token));
    const screen = server.connect('matchId=demo');
    const open = await holdMidInnings();
    for (const [i, bucket] of picks.entries()) await predict(fans[i], { ...open, bucket });
    await control('resume');
    await until(async () => (await mine(fans[0]!))[0]!.points !== null);

    const { instance } = (await mine(fans[0]!))[0]!;
    const balls = (await server.store.ballsSince('demo', 0, 100_000)).filter(
      (b) => b.instance === instance && b.innings === open.innings && b.over === open.over,
    );
    const actual = bucketOf(balls.reduce((sum, ball) => sum + totalRuns(ball), 0));
    for (const [i, pick] of picks.entries()) {
      expect((await mine(fans[i]!))[0]!.points).toBe(pointsFor(pick, actual));
    }

    await screen.until(() => screen.messages.some((m) => m.type === 'leaderboard'));
    expect(screen.messages).toContainEqual(
      expect.objectContaining({ type: 'over_result', instance, ...open, bucket: actual }),
    );
    const { leaderboard } = (await server.call('GET', '/api/matches/demo/leaderboard')).body;
    expect(leaderboard[0]).toEqual({
      rank: 1,
      userId: expect.any(String),
      name: 'Test Fan',
      points: 10,
      predictions: 1,
      exact: 1,
    });
    const points = leaderboard.map((row: { points: number }) => row.points);
    expect(points).toEqual([...points].sort((a, b) => b - a));
    await screen.close();
  });

  it('loses nobody a point when the server restarts in the middle of the over', async () => {
    const other = await createTestDb();
    const before = await startTestServer(other.url);
    const { token } = await before.signupFan();
    let res = { status: 0 };
    // the window can close between reading it and calling it, so try until one lands
    await until(async () => {
      const [{ predictionWindow }] = (await before.call('GET', '/api/matches')).body.matches;
      const { innings, over } = predictionWindow;
      res = await before.call('POST', PATH, { token, body: { innings, over, bucket: '6-10' } });
      return res.status === 201;
    });
    await before.close();

    const after = await startTestServer(other.url);
    await until(async () => {
      const { body } = await after.call('GET', PATH, { token });
      return body.predictions[0].points !== null;
    });
    await after.close();
    await other.drop();
  });
});
