import type { Ball, ServerMessage } from '@krikbuzz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchStore, type MatchStore } from '../lib/store';
import { MatchSocket } from '../lib/ws';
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

let stored: Ball[];
let matches: { id: string; lastSeq: number }[];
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
  matches = [{ id: 'demo', lastSeq: 5 }];
  browser = new EventTarget();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', (url: string) => {
    const highlights = [{ instance: 1, innings: 1, highlights: ['A', 'B', 'C'] }];
    if (url.endsWith('/highlights')) return Promise.resolve(Response.json({ innings: highlights }));
    return Promise.resolve(Response.json(url.includes('/balls') ? { balls: stored } : { matches }));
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
  it('loads history, then connects from the last ball it has', () => {
    expect(seqs()).toEqual([1, 2, 3, 4, 5]);
    expect(FakeSocket.latest.url).toContain('matchId=demo&since=5');
    FakeSocket.latest.accept(5);
    expect(phase()).toBe('live');
    FakeSocket.latest.say(ALL[5]!);
    expect(seqs()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(store.getState().animate).toBe(true);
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

  it('starts afresh when it was away for longer than the server remembers', async () => {
    FakeSocket.latest.accept(5);
    FakeSocket.latest.onclose!();
    await vi.advanceTimersByTimeAsync(1_000);
    const current = innings([runs(6), runs(6)], { firstSeq: 900, instance: 4 });
    FakeSocket.latest.accept(901, [{ type: 'resync', instance: 4, fromSeq: 900 }, ...current]);
    expect(seqs()).toEqual([900, 901]);
    expect(store.getState().cards).toMatchObject([{ instance: 4, runs: 12 }]);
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
});
