import type { Ball } from '@krikbuzz/shared';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Store } from '../src/db/queries';
import { newMatch, replay } from '../src/sim/engine';
import { headerFor } from '../src/sim/runner';
import { createTestDb, range, startTestServer, until, type TestServer } from './helpers';

let db: Awaited<ReturnType<typeof createTestDb>>;
const running: TestServer[] = [];

async function start(overrides: Record<string, string> = {}): Promise<TestServer> {
  const server = await startTestServer(db.url, overrides);
  running.push(server);
  return server;
}

const lastSeq = (server: TestServer) => server.sims.get('demo').status().lastSeq;
const allBalls = (server: TestServer) => server.store.ballsSince('demo', 0, 100_000);

/** Every stored ball must follow from the one before under the laws of the game. */
function expectConsistent(balls: Ball[]): void {
  expect(balls.map((b) => b.seq)).toEqual(range(1, balls.length));
  let state = newMatch('demo', 1);
  for (const ball of balls) {
    if (ball.instance !== state.instance) state = newMatch('demo', ball.instance);
    state = replay(state, ball);
    expect(state.score, `score after seq ${ball.seq}`).toEqual(ball.score);
  }
}

beforeAll(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(running.splice(0).map((s) => s.close()));
});
afterAll(() => db.drop());

describe('simulator', () => {
  it('carries on from the same score after a restart', async () => {
    const first = await start({ SIM_BALL_MS: '20' });
    await until(() => lastSeq(first) >= 25);
    await first.sims.stopAll();
    const before = first.sims.summaries()[0]!;

    const second = await start({ SIM_BALL_MS: '20', SIM_AUTOSTART: 'false' });
    expect(second.sims.summaries()[0]).toEqual(before);
    second.sims.startAll();
    await until(() => lastSeq(second) >= before.lastSeq + 25);
    await second.sims.stopAll();
    expectConsistent(await allBalls(second));
  });

  it('retries a failed write with the same ball and never sends one that is not stored', async () => {
    const server = await start({ SIM_BALL_MS: '50', SIM_AUTOSTART: 'false' });
    const fan = server.connect('matchId=demo');
    await fan.until(() => fan.messages.length > 0);

    const attempts: Parameters<Store['insertBall']>[0][] = [];
    const real = server.store.insertBall.bind(server.store);
    vi.spyOn(server.store, 'insertBall').mockImplementation((ball, seq, header) => {
      attempts.push(ball);
      // fail both tries of the first beat, so the ball has to survive until the next beat
      return attempts.length <= 2 ? Promise.reject(new Error('db down')) : real(ball, seq, header);
    });
    server.sims.startAll();
    await fan.until(() => fan.balls.length >= 5);

    expect(attempts[1]).toEqual(attempts[0]);
    expect(attempts[2]).toEqual(attempts[0]);
    expect(server.metrics.persistFailures).toBe(1);
    await server.sims.stopAll();
    expect(fan.seqs).toEqual(range(fan.seqs[0]!, fan.seqs.at(-1)!));
    expectConsistent(await allBalls(server));
  });

  it('does not store a ball twice when only the reply was lost', async () => {
    const server = await start({ SIM_BALL_MS: '50', SIM_AUTOSTART: 'false' });
    const fan = server.connect('matchId=demo');
    await fan.until(() => fan.messages.length > 0);

    const real = server.store.insertBall.bind(server.store);
    let dropped = false;
    vi.spyOn(server.store, 'insertBall').mockImplementation(async (ball, seq, header) => {
      const result = await real(ball, seq, header);
      if (!dropped) {
        dropped = true;
        throw new Error('connection reset after commit');
      }
      return result;
    });
    server.sims.startAll();
    await fan.until(() => fan.balls.length >= 5);
    await server.sims.stopAll();
    expect(server.metrics.writeConflicts).toBe(1);
    expect(fan.seqs).toEqual(range(fan.seqs[0]!, fan.seqs.at(-1)!));
    expectConsistent(await allBalls(server));
  });

  it('keeps two servers on one database in step, as during a deploy', async () => {
    const old = await start({ SIM_BALL_MS: '30' });
    const fresh = await start({ SIM_BALL_MS: '30' });
    const from = lastSeq(fresh);
    const fans = [old, fresh].map((s) => s.connect(`matchId=demo&since=${from}`));
    await Promise.all(fans.map((f) => f.until(() => f.balls.length >= 40)));
    await Promise.all([old.sims.stopAll(), fresh.sims.stopAll()]);

    for (const fan of fans) expect(fan.seqs).toEqual(range(from + 1, from + fan.seqs.length));
    // commentary is added after the ball, so whoever hears it later may already have the line
    const bare = (b: Ball) => ({ ...b, sentAt: 0, commentary: null, commentarySource: null });
    expect(fans[1]!.balls.slice(0, 40).map(bare)).toEqual(fans[0]!.balls.slice(0, 40).map(bare));
    expectConsistent(await allBalls(old));
  });

  it('leaves the next ball to a server that was bowling a moment ago', async () => {
    const old = await start({ SIM_BALL_MS: '1000' });
    const from = lastSeq(old);
    await until(() => lastSeq(old) > from);
    await old.sims.stopAll();
    const fresh = await start({ SIM_BALL_MS: '1000' });
    await until(() => lastSeq(fresh) > lastSeq(old));
    const [theirs, ours] = await fresh.store.ballsSince('demo', lastSeq(old) - 1, 2);
    expect(ours!.sentAt - theirs!.sentAt).toBeGreaterThan(1200);
  });

  it('sets its clock by a server that bowls at other times', async () => {
    const server = await start({ SIM_BALL_MS: '1500' });
    const other = await start({ SIM_AUTOSTART: 'false' });
    const sim = other.sims.get('demo') as unknown as { tick: () => Promise<void> };
    const from = lastSeq(server);
    await until(() => lastSeq(server) > from);
    await sim.tick(); // reads our ball
    await sim.tick(); // and bowls the next one right away, almost a whole beat before we would
    const taken = lastSeq(other);
    await until(() => lastSeq(server) > taken);
    const [theirs, ours] = await server.store.ballsSince('demo', taken - 1, 2);
    // on our old clock this would be 3000, and our fans would get every ball that late
    expect(ours!.sentAt - theirs!.sentAt).toBeLessThan(2400);
  });

  // 600 writes, which take a busy machine a while
  it('rolls into the next match with seq still rising', { timeout: 20_000 }, async () => {
    const server = await start({ SIM_BALL_MS: '20', SIM_AUTOSTART: 'false' });
    // skip the timer: bowl two and a bit matches as fast as the database allows
    const sim = server.sims.get('demo') as unknown as { tick: () => Promise<void> };
    const fan = server.connect('matchId=demo');
    await fan.until(() => fan.messages.length > 0);
    for (let i = 0; i < 600; i++) await sim.tick();
    await fan.until(() => fan.balls.length === 600);

    const ends = fan.messages.filter((m) => m.type === 'match_end');
    expect(ends.length).toBeGreaterThanOrEqual(2);
    for (const end of ends) {
      expect(end.result).toMatch(/^([A-Z]{3} won by \d+ (run|wicket)s?|Match tied)$/);
    }
    expect(fan.messages.filter((m) => m.type === 'innings_end').length).toBeGreaterThan(
      ends.length,
    );
    expectConsistent(await allBalls(server));
  });

  it('starts a new match when the stored one no longer fits the squads', async () => {
    const server = await start({ SIM_BALL_MS: '20' });
    const startedAt = lastSeq(server);
    await until(() => lastSeq(server) >= startedAt + 3);
    await server.sims.stopAll();
    const { instance, lastSeq: stoppedAt } = server.sims.summaries()[0]!;
    const client = new pg.Client({ connectionString: db.url });
    await client.connect();
    await client.query(`update balls set batter = 'Someone Else' where seq = $1`, [stoppedAt]);
    await client.end();

    const next = await start({ SIM_BALL_MS: '20' });
    await until(() => lastSeq(next) >= stoppedAt + 3);
    expect(next.sims.summaries()[0]!.instance).toBeGreaterThan(instance);
    const [first] = await next.store.ballsSince('demo', stoppedAt, 1);
    expect(first).toMatchObject({
      seq: stoppedAt + 1,
      display: expect.stringMatching(/^0\.[01]$/),
    });
  });

  it('goes on after a ball from a server that has other squads', async () => {
    const server = await start({ SIM_BALL_MS: '20' });
    const startedAt = lastSeq(server);
    await until(() => lastSeq(server) >= startedAt + 3);
    await server.sims.stopAll();
    // a deploy that changes the squads runs next to this server for a minute, and bowls
    const { seq, ...ball } = server.sims.get('demo').lastBall!;
    const theirs = { ...ball, batter: 'Someone Else' };
    await server.store.insertBall(theirs, seq, headerFor(ball.instance, 'live'));

    server.sims.startAll();
    await until(() => lastSeq(server) >= seq + 4);
    expect(server.sims.summaries()[0]!.instance).toBe(ball.instance + 1);
  });

  it('deletes old instances but keeps counting seq from where it was', async () => {
    const server = await start({ SIM_AUTOSTART: 'false' });
    const before = await allBalls(server);
    const newest = before.at(-1)!;
    await server.store.deleteOldInstances(1);
    const after = await allBalls(server);
    expect(new Set(after.map((b) => b.instance))).toEqual(new Set([newest.instance]));
    expect((await server.store.listMatches())[0]!.lastSeq).toBe(newest.seq);
  });
});
