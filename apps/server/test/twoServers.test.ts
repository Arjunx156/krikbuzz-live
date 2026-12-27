import { totalRuns, type ServerEvent } from '@krikbuzz/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createTestDb,
  range,
  startTestServer,
  until,
  type Listener,
  type TestServer,
} from './helpers';

const REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379';
/** Nothing listens there. */
const NO_REDIS = 'redis://localhost:1';

let db: Awaited<ReturnType<typeof createTestDb>>;
const running: TestServer[] = [];

/** Two servers for the same match. The first is already bowling when the second arrives. */
async function startTwo(redisUrl = REDIS_URL, ballMs = 50): Promise<[TestServer, TestServer]> {
  const overrides = { SIM_BALL_MS: String(ballMs), REDIS_URL: redisUrl };
  const first = await startTestServer(db.url, overrides);
  running.push(first);
  const second = await startTestServer(db.url, overrides);
  running.push(second);
  return [first, second];
}

const lastSeq = (server: TestServer) => server.sims.get('demo').status().lastSeq;
const eventsOf = <T extends ServerEvent['type']>(fan: Listener, type: T) =>
  fan.messages.filter((m): m is Extract<ServerEvent, { type: T }> => m.type === type);

/** A fan on each server, both from the same ball on. */
async function fansOnBoth(servers: TestServer[]): Promise<Listener[]> {
  const since = Math.min(...servers.map(lastSeq));
  const fans = servers.map((server) => server.connect(`matchId=demo&since=${since}`));
  await Promise.all(fans.map((fan) => fan.until(() => eventsOf(fan, 'replay_done').length > 0)));
  return fans;
}

function expectNoGaps({ seqs }: Listener): void {
  expect(seqs).toEqual(range(seqs[0]!, seqs.at(-1)!));
}

beforeAll(async () => {
  db = await createTestDb();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(running.splice(0).map((server) => server.close()));
});
afterAll(() => db.drop());

describe('two servers, one match', () => {
  it('gives every fan the same balls, whichever server they are on', async () => {
    const [first, second] = await startTwo();
    const [here, there] = await fansOnBoth([first, second]);
    await Promise.all([here!, there!].map((fan) => fan.until(() => fan.balls.length >= 40)));

    expectNoGaps(here!);
    expectNoGaps(there!);
    expect(there!.balls.slice(0, 40)).toEqual(here!.balls.slice(0, 40));
    // on two clocks of their own they would both go for almost every ball
    expect(first.metrics.writeConflicts + second.metrics.writeConflicts).toBeLessThan(10);
  });

  it('carries on when the server that bowls goes away', async () => {
    const [first, second] = await startTwo();
    const [, fan] = await fansOnBoth([first, second]);
    await fan!.until(() => fan!.balls.length >= 5);
    running.splice(0, 1);
    await first.close();
    const left = lastSeq(first);
    await fan!.until(() => fan!.seqs.at(-1)! >= left + 10);
    expectNoGaps(fan!);
    // the one that stayed waits a little for the other, then takes over
    const takenOver = fan!.balls.findIndex((ball) => ball.seq === left + 1);
    const [last, next] = fan!.balls.slice(takenOver - 1, takenOver + 1);
    expect(next!.sentAt - last!.sentAt).toBeLessThan(1500);
  });

  it('reads a ball from the database when the message about it is lost', async () => {
    const [first, second] = await startTwo();
    const [, fan] = await fansOnBoth([first, second]);
    await fan!.until(() => fan!.balls.length >= 5);
    vi.spyOn(second.sims, 'follow').mockImplementationOnce(() => Promise.resolve());
    const lostAt = lastSeq(second);
    await fan!.until(() => fan!.seqs.at(-1)! >= lostAt + 15);
    expectNoGaps(fan!);
  });

  it('goes on without Redis, because the database keeps them in step', async () => {
    const [first, second] = await startTwo(NO_REDIS);
    const [here, there] = await fansOnBoth([first, second]);
    await Promise.all([here!, there!].map((fan) => fan.until(() => fan.balls.length >= 20)));
    expectNoGaps(here!);
    expectNoGaps(there!);
  });
});

describe('what fans do on one server and see on the other', () => {
  it('chat', async () => {
    const [first, second] = await startTwo();
    const [, there] = await fansOnBoth([first, second]);
    const { token } = await first.signupFan();
    const body = { text: 'What a shot' };
    const sent = await first.call('POST', '/api/matches/demo/chat', { token, body });
    expect(sent.status).toBe(201);
    await there!.until(() => eventsOf(there!, 'chat').length > 0);
    expect(eventsOf(there!, 'chat')).toEqual([{ type: 'chat', ...sent.body.message }]);
  });

  it('a line of commentary that comes after its ball, live and in a later replay', async () => {
    const [first, second] = await startTwo();
    const [, there] = await fansOnBoth([first, second]);
    await there!.until(() => there!.balls.length >= 3);
    const { seq } = there!.balls.at(-1)!;
    const line = { type: 'commentary', ballSeq: seq, text: 'Tidy.', source: 'llm' } as const;
    first.hub.broadcast('demo', line);
    await there!.until(() => eventsOf(there!, 'commentary').some((m) => m.text === 'Tidy.'));
    const res = await second.call('GET', `/api/matches/demo/balls?since=${seq - 1}`);
    expect(res.body.balls[0]).toMatchObject({ seq, commentary: 'Tidy.', commentarySource: 'llm' });
  });

  it('a call, its result and the leaderboard', async () => {
    const [first, second] = await startTwo();
    const fans = await fansOnBoth([first, second]);
    const { token } = await first.signupFan();
    await until(async () => {
      const { innings, over } = second.sims.get('demo').openWindow();
      const body = { innings, over, bucket: '6-10' };
      const res = await second.call('POST', '/api/matches/demo/predictions', { token, body });
      return res.status === 201;
    });
    const boards = () =>
      Promise.all([first, second].map((s) => s.call('GET', '/api/matches/demo/leaderboard'))).then(
        (replies) => replies.map((res) => res.body.leaderboard),
      );
    await until(async () => (await boards()).every((board) => board.length > 0));
    const [here, there] = await boards();
    expect(there).toEqual(here);
    for (const fan of fans) expect(eventsOf(fan, 'over_result')).toHaveLength(1);
  });

  it('the result of an over that the other server has scored, also without Redis', async () => {
    // without Redis the second server is 0.3 s behind, so an over has to last longer than that
    const [first, second] = await startTwo(NO_REDIS, 200);
    const [, there] = await fansOnBoth([first, second]);
    const { token } = await first.signupFan();
    let called = first.sims.get('demo').openWindow();
    await until(async () => {
      called = first.sims.get('demo').openWindow();
      const body = { innings: called.innings, over: called.over, bucket: '6-10' };
      const res = await first.call('POST', '/api/matches/demo/predictions', { token, body });
      return res.status === 201;
    });
    // the over being bowled now may get a result too, but this fan has not seen all of that one
    const inCalledOver = (it: { innings: number; over: number }) =>
      it.innings === called.innings && it.over === called.over;
    const results = () => eventsOf(there!, 'over_result').filter(inCalledOver);
    await there!.until(() => results().length > 0);
    const board = async (server: TestServer) =>
      JSON.stringify((await server.call('GET', '/api/matches/demo/leaderboard')).body);
    await until(async () => (await board(second)) === (await board(first)));

    expect(results()).toHaveLength(1);
    const bowled = there!.balls.filter(inCalledOver);
    expect(results()[0]!.runs).toBe(bowled.reduce((sum, ball) => sum + totalRuns(ball), 0));
  });

  it('the number of people watching, added up', async () => {
    const [first, second] = await startTwo();
    const fans = [...(await fansOnBoth([first, second])), ...(await fansOnBoth([first]))];
    // each server says how many it has every five seconds; here it says so now
    const count = (server: TestServer) =>
      (server.hub as unknown as { broadcastViewers: () => void }).broadcastViewers();
    await until(() => {
      count(first);
      count(second);
      return fans.every((fan) => eventsOf(fan, 'status').at(-1)?.viewers === 3);
    });
  });
});

describe('what an admin does on one server and the other does too', () => {
  const simulate = (server: TestServer, token: string, body: unknown, id = 'demo') =>
    server.call('POST', `/api/matches/${id}/simulate`, { token, body });

  it('pause, decide the next ball, and resume', async () => {
    const [first, second] = await startTwo();
    const [, fan] = await fansOnBoth([first, second]);
    const token = await second.loginAdmin();
    await simulate(second, token, { action: 'pause' });
    await until(() => first.sims.get('demo').status().paused);
    await new Promise((resolve) => setTimeout(resolve, 100)); // let a ball in flight land
    const pausedAt = lastSeq(first);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(lastSeq(first)).toBe(pausedAt);

    await simulate(second, token, { action: 'inject', event: 'six' });
    await simulate(second, token, { action: 'resume' });
    await fan!.until(() => fan!.seqs.at(-1)! > pausedAt + 3);
    expect(fan!.balls.find((ball) => ball.seq === pausedAt + 1)!.event).toBe('six');
    expectNoGaps(fan!);
  });

  it('start another match and take it away again', async () => {
    const [first, second] = await startTwo();
    const token = await first.loginAdmin();
    await simulate(first, token, { action: 'start' }, 'friendly');
    await until(() => second.sims.has('friendly'));
    const fan = second.connect('matchId=friendly&since=0');
    await fan.until(() => fan.balls.length >= 5);
    expect(fan.seqs).toEqual(range(1, fan.seqs.length));

    await simulate(first, token, { action: 'remove' }, 'friendly');
    expect((await fan.closed).code).toBe(4004);
    expect(second.sims.has('friendly')).toBe(false);
  });
});
