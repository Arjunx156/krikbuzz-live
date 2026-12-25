import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Ball } from '@krikbuzz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Metrics } from '../src/metrics/metrics';
import { Hub, type HistoryStore } from '../src/realtime/hub';
import { newMatch, next } from '../src/sim/engine';
import { createRng } from '../src/sim/rng';
import { Listener, range, until } from './helpers';

const RING_SIZE = 5;

/** Real balls from the engine, numbered from 1. */
function makeBalls(count: number): Ball[] {
  const rng = createRng(7);
  let state = newMatch('demo', 1);
  return range(1, count).map((seq) => {
    const step = next(state, rng, 'dot');
    state = step.state;
    return { type: 'ball', seq, ...step.ball, commentary: null, commentarySource: null, sentAt: 0 };
  });
}

const all = makeBalls(60);
let http: Server;
let hub: Hub;
let stored: Ball[];
/** While set, a history read stops here, before or after it takes its snapshot. */
let gateBefore: Promise<void> | null;
let gate: Promise<void> | null;
let reads: number;

const store: HistoryStore = {
  async ballsSince(_matchId, since, limit) {
    reads += 1;
    await gateBefore;
    const snapshot = stored.filter((b) => b.seq > since).slice(0, limit);
    await gate;
    return snapshot;
  },
  oldestSeq: () => Promise.resolve(stored[0]?.seq ?? null),
  firstSeqOfInstance: (_matchId, instance) =>
    Promise.resolve(stored.find((b) => b.instance === instance)?.seq ?? null),
};

function bowl(upTo: number): void {
  for (const ball of all.slice(stored.at(-1)?.seq ?? 0, upTo)) {
    stored.push(ball);
    hub.publish(ball);
  }
}

beforeEach(async () => {
  stored = all.slice(0, 30);
  gate = gateBefore = null;
  reads = 0;
  hub = new Hub(store, new Metrics(), RING_SIZE);
  hub.openRoom('demo', 1, 30, stored.slice(-RING_SIZE));
  http = createServer();
  http.on('upgrade', (request, socket, head) => hub.handleUpgrade(request, socket, head));
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
});
afterEach(() => {
  hub.close();
  http.close();
});

const connect = (query: string) =>
  new Listener(`ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws?${query}`);

describe('joining while balls are being bowled', () => {
  it('neither loses nor repeats a ball published during a slow history read', async () => {
    let open = () => {};
    gate = new Promise((resolve) => (open = resolve));

    const fan = connect('matchId=demo&since=10');
    await fan.until(() => reads === 1);
    bowl(34); // the read has already taken its snapshot, so it will not contain these
    expect(fan.balls).toHaveLength(0);
    open();
    await fan.until(() => fan.messages.some((m) => m.type === 'replay_done'));
    bowl(36);
    await fan.until(() => fan.seqs.at(-1) === 36);

    expect(fan.seqs).toEqual(range(11, 36));
  });

  it('sends a ball once when it is in both the history read and the queue', async () => {
    let open = () => {};
    gateBefore = new Promise((resolve) => (open = resolve));
    const fan = connect('matchId=demo&since=10');
    await fan.until(() => reads === 1);
    bowl(34); // queued for this fan, and stored before the read takes its snapshot
    open();
    await fan.until(() => fan.messages.some((m) => m.type === 'replay_done'));
    bowl(36);
    await fan.until(() => fan.seqs.at(-1) === 36);
    expect(fan.seqs).toEqual(range(11, 36));
  });

  it('holds up when far more balls arrive mid-read than the buffer can keep', async () => {
    let open = () => {};
    gate = new Promise((resolve) => (open = resolve));
    const fan = connect('matchId=demo&since=0');
    await fan.until(() => reads === 1);
    bowl(50); // four times the ring size
    open();
    await fan.until(() => fan.seqs.at(-1) === 50);
    expect(fan.seqs).toEqual(range(1, 50));
  });

  it('keeps other messages behind the balls they came after', async () => {
    let open = () => {};
    gate = new Promise((resolve) => (open = resolve));
    const fan = connect('matchId=demo&since=10');
    await fan.until(() => reads === 1);
    bowl(31);
    hub.broadcast('demo', { type: 'match_end', instance: 1, result: 'Match tied' });
    open();
    await fan.until(() => fan.messages.some((m) => m.type === 'match_end'));
    const order = fan.messages.map((m) => m.type);
    expect(order.indexOf('match_end')).toBeGreaterThan(order.lastIndexOf('ball'));
  });
});

describe('commentary, which follows its ball a few seconds later', () => {
  const linesOf = (fan: Listener) => fan.messages.filter((m) => m.type === 'commentary');
  const returned = (fan: Listener) => fan.messages.some((m) => m.type === 'replay_done');

  it('reaches a fan who dropped after the ball and before its line', async () => {
    hub.addCommentary('demo', 29, 'Tidy.', 'template');
    const fan = connect('matchId=demo&since=30');
    await fan.until(() => returned(fan));
    expect(fan.balls).toHaveLength(0);
    expect(linesOf(fan)).toEqual([
      { type: 'commentary', ballSeq: 29, text: 'Tidy.', source: 'template' },
    ]);
  });

  it('comes inside the ball when the ball is replayed as well', async () => {
    hub.addCommentary('demo', 30, 'Cracked away.', 'llm');
    const fan = connect('matchId=demo&since=29');
    await fan.until(() => returned(fan));
    expect(fan.balls.map((ball) => ball.commentary)).toEqual(['Cracked away.']);
    expect(linesOf(fan)).toEqual([]);
  });
});

describe('replay sources', () => {
  it('serves a short gap from memory without touching the database', async () => {
    const fan = connect('matchId=demo&since=26');
    await fan.until(() => fan.messages.some((m) => m.type === 'replay_done'));
    expect(fan.seqs).toEqual(range(27, 30));
    expect(reads).toBe(0);
  });

  it('tells a fan from a deleted match to resync, then sends the current one', async () => {
    stored = all.slice(20, 30).map((b) => ({ ...b, instance: b.seq > 25 ? 2 : 1 }));
    hub.openRoom('demo', 2, 30, stored.slice(-RING_SIZE));
    const fan = connect('matchId=demo&since=3');
    await fan.until(() => fan.messages.some((m) => m.type === 'replay_done'));
    expect(fan.messages[1]).toEqual({ type: 'resync', instance: 2, fromSeq: 26 });
    expect(fan.seqs).toEqual(range(26, 30));
  });

  it('closes the socket if history cannot be read, so the fan retries', async () => {
    vi.spyOn(store, 'ballsSince').mockRejectedValueOnce(new Error('database down'));
    const fan = connect('matchId=demo&since=1');
    expect((await fan.closed).code).toBe(1011);
    // the server hears about the close slightly after the fan does
    await until(() => hub.clientCount() === 0);
  });
});

describe('shutdown', () => {
  it('closes with 4013 so clients know to come straight back', async () => {
    const fan = connect('matchId=demo');
    await fan.until(() => fan.messages.some((m) => m.type === 'replay_done'));
    hub.close();
    expect((await fan.closed).code).toBe(4013);
  });
});
