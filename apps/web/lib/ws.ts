import type { Ball, ServerMessage } from '@krikbuzz/shared';
import { getBalls, getHighlights, getMatches } from './api';
import { WS_URL } from './config';
import { inningsKey, type Connection, type MatchStore } from './store';

/** Longer than the longest match, so the whole scorecard can be built. */
const HISTORY_BALLS = 320;
/** The server sends something at least every 5 s, so silence means the connection is dead. */
const SILENCE_MS = 6_000;
const PING_EVERY_MS = 5_000;
/** After this long away it is quicker to reload the current match than to replay every ball. */
const STALE_AFTER_MS = 10 * 60_000;
const MAX_BACKOFF_MS = 10_000;
/** Long enough to read "Catching up". The balls themselves are already on screen. */
const SHOW_CATCH_UP_MS = 1_500;
const LATENCY_SAMPLES = 20;

/**
 * Keeps one match on screen up to date: load its history, open the socket, and come back with the
 * last seq we have whenever the connection drops. The server replays exactly what was missed.
 */
export class MatchSocket {
  private ws: WebSocket | null = null;
  private attempt = 0;
  /** Goes up on every hang-up, so an attempt that is still loading knows it was replaced. */
  private turn = 0;
  private lastHeardAt = 0;
  /** Holds balls between hello and replay_done, so a long replay is one update, not hundreds. */
  private replay: Ball[] | null = null;
  private clock = { offset: 0, roundTrip: Infinity };
  private delays: number[] = [];
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private caughtUpTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly matchId: string,
    private readonly store: MatchStore,
  ) {}

  start(): void {
    window.addEventListener('online', this.wake);
    window.addEventListener('offline', this.goOffline);
    document.addEventListener('visibilitychange', this.onVisible);
    if (navigator.onLine) void this.open();
    else this.goOffline();
  }

  stop(): void {
    window.removeEventListener('online', this.wake);
    window.removeEventListener('offline', this.goOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    clearTimeout(this.caughtUpTimer);
    this.hangUp();
  }

  // --- connecting ------------------------------------------------------------------------

  private async open(): Promise<void> {
    this.hangUp();
    const turn = this.turn;
    const { lastSeq, startOver, addBalls } = this.store.getState();
    const stale = lastSeq === 0 || Date.now() - this.lastHeardAt > STALE_AFTER_MS;
    if (stale) {
      const history = await this.fetchHistory().catch(() => 'failed' as const);
      // the phone went offline, the page closed, or another attempt began while we waited
      if (turn !== this.turn) return;
      if (history === 'failed') return this.retryLater();
      if (history === 'missing') return this.giveUp();
      startOver();
      addBalls(history);
      this.fetchHighlights();
    }
    this.connect();
  }

  private async fetchHistory(): Promise<Ball[] | 'missing'> {
    const match = (await getMatches()).find((m) => m.id === this.matchId);
    if (!match) return 'missing';
    return getBalls(this.matchId, Math.max(0, match.lastSeq - HISTORY_BALLS));
  }

  /** A nice extra, so the match carries on without it when it fails. */
  private fetchHighlights(): void {
    getHighlights(this.matchId).then(
      (finished) => {
        for (const { instance, innings, highlights } of finished) {
          this.store.getState().addHighlights(inningsKey(instance, innings), highlights);
        }
      },
      () => {},
    );
  }

  private connect(): void {
    const { lastSeq } = this.store.getState();
    const ws = new WebSocket(`${WS_URL}?matchId=${this.matchId}&since=${lastSeq}`);
    this.ws = ws;
    this.heard();
    ws.onopen = () => {
      this.ping();
      this.pingTimer = setInterval(() => this.ping(), PING_EVERY_MS);
    };
    ws.onmessage = (event: MessageEvent<string>) => {
      this.heard();
      this.receive(JSON.parse(event.data) as ServerMessage);
    };
    ws.onclose = () => this.retryLater();
  }

  /** Lets go of the socket without waiting for the other side to agree. */
  private hangUp(): void {
    this.turn += 1;
    clearTimeout(this.retryTimer);
    clearTimeout(this.silenceTimer);
    clearInterval(this.pingTimer);
    this.replay = null;
    if (!this.ws) return;
    this.ws.onopen = this.ws.onmessage = this.ws.onclose = null;
    this.ws.close();
    this.ws = null;
  }

  /** Waits longer after each failure, and never the same time as everyone else. */
  private retryLater(): void {
    this.hangUp();
    const backoff = Math.min(MAX_BACKOFF_MS, 500 * 2 ** this.attempt);
    const wait = backoff * (0.5 + Math.random());
    this.attempt += 1;
    this.setConnection({ phase: 'reconnecting', retryAt: Date.now() + wait });
    this.retryTimer = setTimeout(() => void this.open(), wait);
  }

  private giveUp(): void {
    this.hangUp();
    this.setConnection({ phase: 'missing' });
  }

  // --- listening -------------------------------------------------------------------------

  private receive(message: ServerMessage): void {
    const state = this.store.getState();
    const { addBalls, startOver, setViewers, lastSeq } = state;
    switch (message.type) {
      case 'hello': {
        this.replay = [];
        const missed = Math.max(0, message.lastSeq - lastSeq);
        if (missed > 0) this.setConnection({ phase: 'catching-up', missed });
        return;
      }
      case 'ball':
        if (this.replay) {
          this.replay.push(message);
          return;
        }
        // cannot happen while the server keeps its promise; if it does, ask again from here
        if (message.seq > lastSeq + 1) return void this.open();
        this.timeDelivery(message.sentAt);
        return addBalls([message], { live: true });
      case 'resync':
        // we were away for longer than the server remembers, so it sends the current match whole
        return startOver();
      case 'replay_done':
        // a single missed ball still animates: it is the newest thing on screen
        addBalls(this.replay ?? [], { live: this.replay?.length === 1 });
        this.replay = null;
        this.attempt = 0;
        return this.settle();
      case 'closing':
        // Render's proxy hides close codes, so the server says why in a message first
        if (message.code === 4000 || message.code === 4004) return this.giveUp();
        return this.retryLater();
      case 'pong':
        return this.setClock(message.t, message.serverTime);
      case 'status':
        return setViewers(message.viewers);
      case 'commentary':
        return state.addCommentary(message.ballSeq, message.text, message.source);
      case 'over_result':
        return state.settleOver(message, message.runs);
      case 'leaderboard':
        return state.setLeaderboard(message.top);
      case 'chat':
        return state.addChat([message]);
      case 'innings_summary':
        return state.addHighlights(
          inningsKey(message.instance, message.innings),
          message.highlights,
        );
      case 'innings_end':
      case 'match_end':
        return; // the feed works these out from the balls
    }
  }

  private settle(): void {
    const { connection } = this.store.getState();
    clearTimeout(this.caughtUpTimer);
    const live = () => this.setConnection({ phase: 'live', retryAt: null, missed: 0 });
    if (connection.phase !== 'catching-up') return live();
    this.caughtUpTimer = setTimeout(() => {
      if (this.store.getState().connection.phase === 'catching-up') live();
    }, SHOW_CATCH_UP_MS);
  }

  /** Every message restarts the countdown. A dead connection can look open for minutes. */
  private heard(): void {
    this.lastHeardAt = Date.now();
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => this.retryLater(), SILENCE_MS);
  }

  // --- timing ----------------------------------------------------------------------------

  private ping(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    }
  }

  /** The fastest round trip pins the server's clock down best, so only a faster one replaces it. */
  private setClock(sentAt: number, serverTime: number): void {
    const now = Date.now();
    const roundTrip = now - sentAt;
    if (roundTrip >= this.clock.roundTrip) return;
    this.clock = { roundTrip, offset: serverTime - (sentAt + now) / 2 };
  }

  private timeDelivery(sentAt: number): void {
    if (this.clock.roundTrip === Infinity) return;
    const delay = Math.max(0, Date.now() + this.clock.offset - sentAt);
    this.delays = [...this.delays, delay].slice(-LATENCY_SAMPLES);
    const sorted = [...this.delays].sort((a, b) => a - b);
    this.setConnection({
      latencyMs: Math.round(sorted[Math.floor(sorted.length / 2)]!),
      slowestMs: Math.round(sorted.at(-1)!),
    });
  }

  // --- the device ------------------------------------------------------------------------

  /** Reconnects at once: the network is back, the tab woke up, or the fan pressed Try now. */
  readonly wake = (): void => {
    if (this.isMissing()) return;
    this.attempt = 0;
    this.setConnection({ phase: 'reconnecting', retryAt: null });
    void this.open();
  };

  private readonly goOffline = (): void => {
    this.hangUp();
    this.setConnection({ phase: 'offline', retryAt: null });
  };

  /** Phones freeze background tabs. Coming back should not wait for a timer. */
  private readonly onVisible = (): void => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    const quiet = Date.now() - this.lastHeardAt > SILENCE_MS;
    if (quiet || this.ws?.readyState !== WebSocket.OPEN) this.wake();
  };

  private isMissing(): boolean {
    return this.store.getState().connection.phase === 'missing';
  }

  private setConnection(change: Partial<Connection>): void {
    this.store.getState().setConnection(change);
  }
}
