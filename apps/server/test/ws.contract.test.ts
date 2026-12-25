import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, range, startTestServer, type TestServer } from './helpers';

let db: Awaited<ReturnType<typeof createTestDb>>;
let server: TestServer;
const lastSeq = () => server.sims.get('demo').status().lastSeq;

beforeAll(async () => {
  db = await createTestDb();
  server = await startTestServer(db.url);
  const warmUp = server.connect('matchId=demo');
  await warmUp.until(() => lastSeq() > 40);
  await warmUp.close();
});
afterAll(async () => {
  await server.close();
  await db.drop();
});

describe('/ws', () => {
  it('says hello, then sends live balls with a rising integer seq', async () => {
    const fan = server.connect('matchId=demo');
    await fan.until(() => fan.balls.length >= 5);
    expect(fan.messages[0]).toMatchObject({ type: 'hello', matchId: 'demo', protocol: 1 });
    expect(fan.seqs).toEqual(range(fan.seqs[0]!, fan.seqs.at(-1)!));
    expect(fan.balls[0]).toMatchObject({ type: 'ball', matchId: 'demo' });
    expect(Math.abs(Date.now() - fan.balls.at(-1)!.sentAt)).toBeLessThan(1000);
    await fan.close();
  });

  it('replays every missed ball in order before live ones', async () => {
    const since = lastSeq() - 20;
    const fan = server.connect(`matchId=demo&since=${since}`);
    await fan.until(() => fan.balls.length >= 30);
    expect(fan.seqs).toEqual(range(since + 1, since + fan.seqs.length));

    const done = fan.messages.findIndex((m) => m.type === 'replay_done');
    const before = fan.messages.slice(0, done).filter((m) => m.type === 'ball');
    expect(before.length).toBeGreaterThanOrEqual(20);
    expect(fan.messages[done]).toMatchObject({ upToSeq: before.at(-1)!.seq });
    await fan.close();
  });

  it('gives a fan who drops and returns exactly what they missed', async () => {
    const first = server.connect('matchId=demo');
    await first.until(() => first.balls.length >= 3);
    await first.close();
    const last = first.seqs.at(-1)!;

    await first.until(() => lastSeq() > last + 5);
    const second = server.connect(`matchId=demo&since=${last}`);
    await second.until(() => second.balls.length >= 10);
    expect(second.seqs).toEqual(range(last + 1, last + second.seqs.length));
    await second.close();
  });

  it('sends the same ball to every fan', async () => {
    const fans = Array.from({ length: 20 }, () => server.connect('matchId=demo'));
    await Promise.all(fans.map((f) => f.until(() => f.balls.length >= 10)));
    const shared = Math.max(...fans.map((f) => f.seqs[0]!));
    const views = fans.map((f) => JSON.stringify(f.balls.find((b) => b.seq === shared)));
    expect(new Set(views).size).toBe(1);
    await Promise.all(fans.map((f) => f.close()));
  });

  it('keeps seq off everything that is not a ball', async () => {
    const fan = server.connect(`matchId=demo&since=${lastSeq() - 5}`);
    fan.ws.on('open', () => fan.ws.send(JSON.stringify({ type: 'ping', t: 123 })));
    await fan.until(() => fan.messages.some((m) => m.type === 'pong'));
    expect(fan.messages.find((m) => m.type === 'pong')).toMatchObject({
      t: 123,
      serverTime: expect.any(Number),
    });
    for (const m of fan.messages) if (m.type !== 'ball') expect(m).not.toHaveProperty('seq');
    await fan.close();
  });

  it('does not count a page that only lists the match as somebody watching', async () => {
    const list = server.connect('matchId=demo&watch=0');
    await list.until(() => list.balls.length >= 2);
    const { ws } = (await server.call('GET', '/api/status')).body;
    expect(ws).toMatchObject({ connected: 1, rooms: { demo: 0 } });
    expect(server.hub.isWatched('demo')).toBe(false);
    const fan = server.connect('matchId=demo');
    await fan.until(() => fan.balls.length >= 1);
    expect(server.hub.viewers()).toEqual({ demo: 1 });
    await Promise.all([list.close(), fan.close()]);
  });

  it('survives junk from a client', async () => {
    const fan = server.connect('matchId=demo');
    fan.ws.on('open', () =>
      ['nope', 'null', '[]', '{"type":"ping"}'].forEach((s) => fan.ws.send(s)),
    );
    await fan.until(() => fan.balls.length >= 3);
    expect(fan.ws.readyState).toBe(fan.ws.OPEN);
    await fan.close();

    const loud = server.connect('matchId=demo');
    loud.ws.on('open', () => loud.ws.send('x'.repeat(5000)));
    expect((await loud.closed).code).toBe(1009);
  });

  it.each([
    ['no matchId', '', 4000],
    ['a bad since', 'matchId=demo&since=abc', 4000],
    ['a negative since', 'matchId=demo&since=-1', 4000],
    ['an unknown match', 'matchId=nope', 4004],
  ])(
    'closes on %s, and says so in a message for clients behind a proxy',
    async (_, query, code) => {
      const fan = server.connect(query);
      expect((await fan.closed).code).toBe(code);
      expect(fan.messages).toEqual([{ type: 'closing', code, reason: expect.any(String) }]);
    },
  );

  it('treats a since from the future as live only', async () => {
    const fan = server.connect('matchId=demo&since=999999999');
    await fan.until(() => fan.balls.length >= 3);
    expect(fan.seqs).toEqual(range(fan.seqs[0]!, fan.seqs.at(-1)!));
    await fan.close();
  });
});

describe('shutdown', () => {
  it('says goodbye with 4013 and does not wait long for a fan who never answers', async () => {
    const own = await createTestDb();
    const leaving = await startTestServer(own.url);
    const fan = leaving.connect('matchId=demo');
    const silent = leaving.connect('matchId=demo');
    await Promise.all([fan, silent].map((f) => f.until(() => f.balls.length >= 1)));
    // gone without a word, so its answer never comes
    silent.ws.pause();

    const startedAt = performance.now();
    await leaving.close();
    expect(performance.now() - startedAt).toBeLessThan(2_500);
    expect(await fan.closed).toEqual({ code: 4013, reason: 'server_restarting' });
    expect(fan.messages.at(-1)).toMatchObject({ type: 'closing', code: 4013 });
    silent.ws.terminate();
    await own.drop();
  });
});
