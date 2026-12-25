import type { Ball, MatchSummary, Prediction, ServerMessage } from '@krikbuzz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchStore, type MatchStore } from '../lib/store';
import { MatchSocket } from '../lib/ws';
import { useSession } from '../lib/session';
import { innings, runs } from './balls';

const ALL = innings(Array.from({ length: 12 }, () => runs(1)));
const upTo = (seq: number) => ALL.filter((b) => b.seq <= seq);

/** Stands in for the browser's WebSocket. The test plays the server. */
class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  // --- the server's side
  accept(lastSeq: number, replay: ServerMessage[] = []) {
    this.readyState = 1;
    this.onopen?.();
    this.say({ type: 'hello', matchId: 'demo', serverTime: 0, lastSeq, instance: 1, protocol: 1 });
    replay.forEach((message) => this.say(message));
    this.say({ type: 'replay_done', upToSeq: lastSeq, replayed: replay.length });
  }
  say(message: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  static get latest() {
    return FakeSocket.all.at(-1)!;
  }
}

/** What the server would answer to a request for the whole match, or null when it is down. */
const row = (rank: number) => ({
  rank,
  userId: `fan ${rank}`,
  name: `Fan ${rank}`,
  points: 50 - rank,
  predictions: 5,
  exact: 2,
});
const BOARD = Array.from({ length: 14 }, (_, i) => row(i + 1));

let stored: Ball[] | null;
let requests: string[];
let browser: EventTarget;
let store: MatchStore;
let socket: MatchSocket;

const flush = () => vi.advanceTimersByTimeAsync(0);
const phase = () => store.getState().connection.phase;
const seqs = () => store.getState().balls.map((b) => b.seq);

beforeEach(async () => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  stored = upTo(5);
  requests = [];
  browser = new EventTarget();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', (url: string) => {
    requests.push(url.replace(/.*\/matches\//, ''));
    if (!stored) return Promise.reject(new TypeError('no route to host'));
    const highlights = [{ instance: 1, innings: 1, highlights: ['A', 'B', 'C'] }];
    if (!url.includes('/demo/')) return Promise.resolve(new Response('{}', { status: 404 }));
    if (url.endsWith('/leaderboard')) return Promise.resolve(Response.json({ leaderboard: BOARD }));
    return Promise.resolve(Response.json({ match: { id: 'demo' }, balls: stored, highlights }));
  });
  store = createMatchStore(null);
  socket = new MatchSocket('demo', store);
  socket.start();
  await flush();
});

afterEach(() => {
  socket.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('MatchSocket', () => {
  it('loads the match in one request, then connects from the last ball it has', () => {
    expect(requests).toEqual(['demo/snapshot']);
    expect(seqs()).toEqual([1, 2, 3, 4, 5]);
    expect(store.getState().highlights).toEqual({ '1-1': ['A', 'B', 'C'] });
    expect(FakeSocket.latest.url).toContain('matchId=demo&since=5');
    FakeSocket.latest.accept(5);
    expect(phase()).toBe('live');
    FakeSocket.latest.say(ALL[5]!);
    expect(seqs()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(store.getState().animate).toBe(true);
  });

  it('connects at once when the page came with the match in it', async () => {
    socket.stop();
    FakeSocket.all = [];
    requests = [];
    const match = { id: 'demo' } as MatchSummary;
    store = createMatchStore({ match, balls: upTo(5), highlights: [] });
    socket = new MatchSocket('demo', store);
    socket.start();
    await flush();
    expect(requests).toEqual([]);
    expect(FakeSocket.latest.url).toContain('since=5');
  });

  it('keeps trying when the first request fails', async () => {
    socket.stop();
    stored = null;
    store = createMatchStore(null);
    socket = new MatchSocket('demo', store);
    socket.start();
    await flush();
    expect(phase()).toBe('reconnecting');
    stored = upTo(5);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(seqs()).toEqual([1, 2, 3, 4, 5]);
  });

  it('stops when there is no such match to load', async () => {
    socket.stop();
    socket = new MatchSocket('nope', createMatchStore(null));
    const calls = FakeSocket.all.length;
    socket.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(calls);
  });

  it('comes back after a drop with every missed ball, in one update', async () => {
    FakeSocket.latest.accept(5);
    FakeSocket.latest.onclose!();
    expect(phase()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.all).toHaveLength(2);

    let updates = 0;
    const stop = store.subscribe((now, before) => (updates += now.balls === before.balls ? 0 : 1));
    FakeSocket.latest.accept(9, ALL.slice(5, 9));
    stop();
    expect(updates).toBe(1);
    expect(seqs()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(store.getState().connection).toMatchObject({ phase: 'catching-up', missed: 4 });
    await vi.advanceTimersByTimeAsync(1_500);
    expect(phase()).toBe('live');
  });

  it.each([
    [3, 'live'],
    [4, 'catching-up'],
  ])('when a page opens %i balls behind it is %s', (missed, expected) => {
    FakeSocket.latest.accept(5 + missed, ALL.slice(5, 5 + missed));
    expect(phase()).toBe(expected);
    expect(seqs()).toHaveLength(5 + missed);
  });

  it('treats six silent seconds as a dead connection', async () => {
    FakeSocket.latest.accept(5);
    await vi.advanceTimersByTimeAsync(5_900);
    expect(phase()).toBe('live');
    await vi.advanceTimersByTimeAsync(200);
    expect(phase()).toBe('reconnecting');
  });

  it('asks again when a ball is missing, and never shows the gap', () => {
    FakeSocket.latest.accept(5);
    FakeSocket.latest.say(ALL[7]!);
    expect(seqs()).toEqual([1, 2, 3, 4, 5]);
    expect(FakeSocket.latest.url).toContain('since=5');
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('waits longer after each failure, up to ten seconds or so', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      FakeSocket.latest.onclose!();
      waits.push(store.getState().connection.retryAt! - Date.now());
      await vi.advanceTimersByTimeAsync(waits.at(-1)!);
    }
    expect(waits).toEqual([500, 1_000, 2_000, 4_000, 8_000, 10_000, 10_000]);
    vi.restoreAllMocks();
  });

  it('stops trying when the server says there is no such match', async () => {
    FakeSocket.latest.accept(5);
    FakeSocket.latest.say({ type: 'closing', code: 4004, reason: 'unknown_match' });
    expect(phase()).toBe('missing');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it.each([
    ['is more than two matches behind', 2_000],
    ['finds the server counting from one again', 2],
  ])('loads the match again when it %s', async (_, lastSeq) => {
    FakeSocket.latest.accept(5);
    FakeSocket.latest.onclose!();
    await vi.advanceTimersByTimeAsync(1_000);
    stored = innings([runs(6), runs(6)], { firstSeq: 900, instance: 9 });
    FakeSocket.latest.accept(lastSeq);
    await flush();
    expect(seqs()).toEqual([900, 901]);
    expect(FakeSocket.latest.url).toContain('since=901');
  });

  it('hangs up when nobody has looked for five minutes, and is back at once', async () => {
    const look = (state: string) => {
      Object.assign(document, { visibilityState: state });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const heartbeat = setInterval(
      () => FakeSocket.latest.say({ type: 'status', viewers: 1 }),
      2_500,
    );
    FakeSocket.latest.accept(5);
    look('hidden');
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    look('visible');
    look('hidden');
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(FakeSocket.latest.readyState).toBe(1);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(FakeSocket.latest.readyState).toBe(3);
    clearInterval(heartbeat);
    look('visible');
    await flush();
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('asks for the rest of the leaderboard only for a fan with calls who is not in the top', async () => {
    const say = async () => {
      requests = [];
      FakeSocket.latest.say({ type: 'leaderboard', instance: 1, top: BOARD.slice(0, 10) });
      await flush();
      return store.getState().leaderboard!.length;
    };
    FakeSocket.latest.accept(5);
    expect(await say()).toBe(10);
    const user = { id: 'fan 12', email: '', name: 'Fan 12', role: 'fan' as const };
    useSession.setState({ session: { token: 't', user } });
    expect(await say()).toBe(10);
    store.setState({ mine: [{ id: 1 } as Prediction] });
    expect(await say()).toBe(14);
    expect(requests).toEqual(['demo/leaderboard']);
    useSession.setState({ session: null });
  });

  it('pauses offline and reconnects at once when the network returns', async () => {
    FakeSocket.latest.accept(5);
    browser.dispatchEvent(new Event('offline'));
    expect(phase()).toBe('offline');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(FakeSocket.all).toHaveLength(1);
    browser.dispatchEvent(new Event('online'));
    await flush();
    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.latest.url).toContain('since=5');
  });

  it('opens one socket even if it is woken while history is still loading', async () => {
    socket.stop();
    FakeSocket.all = [];
    store = createMatchStore(null);
    socket = new MatchSocket('demo', store);
    socket.start();
    browser.dispatchEvent(new Event('online'));
    await flush();
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('measures delivery time on the server clock', () => {
    FakeSocket.latest.accept(5);
    const now = Date.now();
    // the server's clock runs a minute ahead, and the ping took no time at all
    FakeSocket.latest.say({ type: 'pong', t: now, serverTime: now + 60_000 });
    FakeSocket.latest.say({ ...ALL[5]!, sentAt: now + 60_000 - 84 });
    expect(store.getState().connection.latencyMs).toBe(84);
  });

  it('forgets deliveries timed with a worse clock', () => {
    FakeSocket.latest.accept(5);
    const now = Date.now();
    // the first ping took 400 ms, and all of it on the way back
    FakeSocket.latest.say({ type: 'pong', t: now - 400, serverTime: now - 400 });
    FakeSocket.latest.say({ ...ALL[5]!, sentAt: now - 90 });
    expect(store.getState().connection.latencyMs).not.toBe(90);
    FakeSocket.latest.say({ type: 'pong', t: now, serverTime: now });
    FakeSocket.latest.say({ ...ALL[6]!, sentAt: now - 90 });
    expect(store.getState().connection.latencyMs).toBe(90);
  });
});
