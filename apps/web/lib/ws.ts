import type { Ball, LeaderboardRow, ServerMessage } from '@krikbuzz/shared';
import { ApiError, getLeaderboard, getSnapshot } from './api';
import { WS_URL } from './config';
import { useSession } from './session';
import { inningsKey, type Connection, type MatchStore } from './store';

/** This many balls behind, it is quicker to load the current match than to replay them all. */
const TOO_FAR_BEHIND = 600;
/** The server sends something at least every 5 s, so silence means the connection is dead. */
const SILENCE_MS = 6_000;
const PING_EVERY_MS = 5_000;
/** The first ping goes out on opening. Two more soon after, because one can be unlucky. */
const EARLY_PINGS_MS = [250, 750];
const MAX_BACKOFF_MS = 10_000;
/** A tab nobody has looked at for this long lets go, and is back the moment somebody does. */
const HIDDEN_FOR_MS = 5 * 60_000;
/** Long enough to read "Catching up". The balls themselves are already on screen. */
const SHOW_CATCH_UP_MS = 1_500;
const LATENCY_SAMPLES = 20;
/** A page that opens is a ball or two behind its own HTML. Nobody missed those. */
const NOT_MISSED = 3;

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
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly matchId: string,
    private readonly store: MatchStore,
    /** False on the home page, which nobody would call watching. */
    private readonly watching = true,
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
    clearTimeout(this.hiddenTimer);
    this.hangUp();
  }

  // --- connecting ------------------------------------------------------------------------

  private async open(): Promise<void> {
    this.hangUp();
    const turn = this.turn;
    // usually the page came with the match in it, and there is nothing to load
    if (this.store.getState().lastSeq === 0) {
      const found = await getSnapshot(this.matchId).catch((error: ApiError) => error);
      // the phone went offline, the page closed, or another attempt began while we waited
      if (turn !== this.turn) return;
      if (found instanceof Error) {
        return found.status === 404 ? this.giveUp() : this.retryLater();
      }
      this.store.getState().load(found);
    }
    this.connect();
  }

  private connect(): void {
    const { lastSeq } = this.store.getState();
    const list = this.watching ? '' : '&watch=0';
    const ws = new WebSocket(`${WS_URL}?matchId=${this.matchId}&since=${lastSeq}${list}`);
    this.ws = ws;
    this.heard();
    ws.onopen = () => {
      this.ping();
      for (const wait of EARLY_PINGS_MS) setTimeout(() => this.ping(), wait);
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
    const { addBalls, startOver, setViewers, lastSeq, connection } = state;
    switch (message.type) {
      case 'hello': {
        this.replay = [];
        const missed = message.lastSeq - lastSeq;
        // below zero, the server has started counting again: it is not the match we know
        if (missed > TOO_FAR_BEHIND || missed < 0) {
          startOver();
          return void this.open();
        }
        const opening = connection.phase === 'connecting';
        if (missed > (opening ? NOT_MISSED : 0)) {
          this.setConnection({ phase: 'catching-up', missed });
        }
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
        return this.updateLeaderboard(message.top);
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
      case 'resync':
        return; // only for somebody hours behind, and by then we have loaded the match again
    }
  }

  /** Everybody gets the same ten rows. A fan who has points but is not in them asks for the rest. */
  private updateLeaderboard(top: LeaderboardRow[]): void {
    const { mine, setLeaderboard } = this.store.getState();
    const me = useSession.getState().session?.user.id;
    if (!me || mine.length === 0 || top.some((row) => row.userId === me)) {
      return setLeaderboard(top);
    }
    getLeaderboard(this.matchId).then(setLeaderboard, () => setLeaderboard(top));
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

  /**
   * The fastest round trip pins the server's clock down best, so only a faster one replaces it.
   * Whatever was timed with the worse clock is thrown away.
   */
  private setClock(sentAt: number, serverTime: number): void {
    const now = Date.now();
    const roundTrip = now - sentAt;
    if (roundTrip >= this.clock.roundTrip) return;
    this.clock = { roundTrip, offset: serverTime - (sentAt + now) / 2 };
    this.delays = [];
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
    clearTimeout(this.hiddenTimer);
    if (document.visibilityState !== 'visible') {
      this.hiddenTimer = setTimeout(() => this.hangUp(), HIDDEN_FOR_MS);
      return;
    }
    if (!navigator.onLine) return;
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
