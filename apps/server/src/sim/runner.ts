import { setTimeout as sleep } from 'node:timers/promises';
import {
  openOver,
  type Ball,
  type EngineBall,
  type MatchSummary,
  type OverId,
} from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { MatchHeader, Store } from '../db/queries';
import type { Metrics } from '../metrics/metrics';
import type { Bus } from '../realtime/bus';
import type { Hub } from '../realtime/hub';
import { newMatch, next, replay, type EngineState } from './engine';
import { fixture } from './players';
import { createRng, type Rng } from './rng';
import type { Outcome } from './weights';

const RETRY_MS = 200;
const PAUSE_MS = 60_000;
const ODD_SPEED_MS = 5 * 60_000;
const CATCH_UP_LIMIT = 1000;
/** How much longer than usual a server waits when another one is bowling, before it takes over. */
const HEAD_START_MS = 300;

export interface SimulatorDeps {
  store: Store;
  hub: Hub;
  bus: Bus;
  metrics: Metrics;
  log: FastifyBaseLogger;
  seed: number;
  ringSize: number;
  /** Our own line of commentary, if one goes out with the ball. Instant, because no model writes it. */
  lineFor?: (ball: Ball) => string | null;
  /** Scoring, commentary and so on. Called once a ball is out, so it cannot slow one down. */
  afterBall?: (ball: Ball) => void;
  afterRemoval?: (matchId: string) => void;
}

export function headerFor(instance: number, status: MatchHeader['status']): MatchHeader {
  const { batFirst, bowlFirst } = fixture(instance);
  return {
    title: `${batFirst.name} v ${bowlFirst.name}`,
    status,
    teamA: batFirst.code,
    teamB: bowlFirst.code,
  };
}

/** Bowls one match on a timer: engine, then database, then every fan. */
export class Simulator {
  private state: EngineState;
  private rng: Rng;
  private lastSeq = 0;
  lastBall: Ball | undefined;
  private lastBallAt: number | null = null;

  private running = false;
  private paused = false;
  private autoResume: NodeJS.Timeout | undefined;
  private readonly usualMs: number;
  private speedReset: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;
  private nextAt = 0;
  private inFlight: Promise<void> | null = null;

  /** Bowled but not stored yet. Kept so a failed write retries this ball, not a new one. */
  private pending: { ball: EngineBall; state: EngineState } | null = null;
  private forced: Outcome | undefined;
  private restartRequested = false;

  constructor(
    readonly matchId: string,
    private ballMs: number,
    /** The demo starts a new match when one ends. Other matches stop. */
    private readonly loops: boolean,
    private readonly deps: SimulatorDeps,
  ) {
    this.usualMs = ballMs;
    this.state = newMatch(matchId, 1);
    this.rng = createRng(deps.seed + 1);
  }

  /** Rebuilds the match from stored balls, so a restart carries on from the same score. */
  async load(rowInstance: number, rowLastSeq: number): Promise<void> {
    const { store, hub, ringSize, seed } = this.deps;
    const recent = await store.recentBalls(this.matchId, ringSize);
    const last = recent.at(-1);
    const instance = last?.instance ?? rowInstance;
    const played = recent.filter((b) => b.instance === instance);
    this.state = this.replayAll(newMatch(this.matchId, instance), played);
    this.lastSeq = last?.seq ?? rowLastSeq;
    this.lastBall = last;
    // seeded by match, and by progress so a resumed match does not repeat its opening overs
    this.rng = createRng(seed + instance + played.length * 7919);
    hub.openRoom(this.matchId, instance, this.lastSeq, recent);
  }

  /**
   * The match after these balls. If the squads or the rules have changed since they were bowled, as
   * a deploy can do, that match cannot be continued and the next beat starts a new one.
   */
  private replayAll(from: EngineState, balls: Ball[]): EngineState {
    try {
      return balls.reduce(replay, from);
    } catch (err) {
      this.deps.log.warn({ err, matchId: this.matchId }, 'sim_match_abandoned');
      this.restartRequested = true;
      return newMatch(this.matchId, from.instance);
    }
  }

  // --- the clock -------------------------------------------------------------------------

  start(): void {
    if (this.running || this.isFinished()) return;
    this.running = true;
    this.nextAt = this.dueAfterOthers(); // during a deploy the old server is still bowling
    this.schedule();
  }

  /**
   * When to bowl if the last ball may have come from another server. That server is about to bowl
   * the next one too, so this is a little later: only if nothing has come from it by then.
   */
  private dueAfterOthers(): number {
    const longest = this.ballMs + HEAD_START_MS;
    const sinceLast = Date.now() - (this.lastBall?.sentAt ?? 0);
    return performance.now() + Math.min(longest, Math.max(0, longest - sinceLast));
  }

  /** Stops the clock and waits for a ball that is already on its way to the database. */
  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    clearTimeout(this.autoResume);
    clearTimeout(this.speedReset);
    await this.inFlight;
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (!this.running || this.paused || this.inFlight) return;
    const wait = Math.max(0, this.nextAt - performance.now());
    this.timer = setTimeout(() => {
      this.inFlight = this.beat().finally(() => {
        this.inFlight = null;
        this.schedule();
      });
    }, wait);
  }

  /**
   * One beat of the clock. Beats are timed from the last due time, not from when the work
   * finished, so they do not drift. Only one runs at a time, because the next is scheduled
   * after this one is done.
   */
  private async beat(): Promise<void> {
    this.nextAt += this.ballMs; // before the tick, which moves it if another server is bowling
    try {
      await this.tick();
    } catch (err) {
      this.deps.log.error({ err, matchId: this.matchId }, 'sim_tick_failed');
    }
    const now = performance.now();
    if (this.nextAt < now) {
      // slow database or a sleeping laptop: skip the missed beats, never bowl them in a burst
      this.deps.metrics.tickOverruns += 1;
      this.deps.log.warn({ matchId: this.matchId, lateMs: now - this.nextAt }, 'sim_tick_overrun');
      this.nextAt = now + this.ballMs;
    }
  }

  // --- one ball --------------------------------------------------------------------------

  private async tick(): Promise<void> {
    const { metrics, hub, bus } = this.deps;
    const startedAt = performance.now();
    if (this.restartRequested || this.state.result !== null) this.startNextMatch();

    if (!this.pending) {
      this.pending = next(this.state, this.rng, this.forced);
      this.forced = undefined;
    }
    const { ball, state } = this.pending;
    const seq = await this.persist(ball, state);
    this.pending = null;
    if (seq === null) return this.catchUp();

    // stored first, sent second: no fan ever sees a ball that a reload would lose
    const bare = { commentary: null, commentarySource: null, sentAt: Date.now() };
    const stored: Ball = { type: 'ball', seq, ...ball, ...bare };
    const line = this.deps.lineFor?.(stored);
    if (line) Object.assign(stored, { commentary: line, commentarySource: 'template' });
    bus.send({ kind: 'ball', ball: stored }); // before our own fans, because it has further to go
    hub.publish(stored);
    metrics.tickToSendMs.add(performance.now() - startedAt);
    this.advance(stored, state);
    this.deps.afterBall?.(stored);
  }

  /** Tries twice. If both fail it throws, and `pending` keeps the ball for the next beat. */
  private async persist(ball: EngineBall, state: EngineState): Promise<number | null> {
    const { store, metrics, log } = this.deps;
    const finished = state.result !== null && !this.loops;
    const header = headerFor(ball.instance, finished ? 'completed' : 'live');
    const insert = async () => {
      const startedAt = performance.now();
      const seq = await store.insertBall(ball, this.lastSeq, header);
      metrics.insertMs.add(performance.now() - startedAt);
      return seq;
    };
    try {
      return await insert();
    } catch (err) {
      metrics.persistFailures += 1;
      log.warn({ err, matchId: this.matchId }, 'sim_persist_failed');
      await sleep(RETRY_MS);
      return insert();
    }
  }

  /**
   * Our seq was already taken. Either our own earlier attempt was stored and only the reply was
   * lost, or another server is bowling this match, as happens for a minute during a deploy.
   * Both have the same answer: take what the database has and carry on from there.
   */
  private async catchUp(): Promise<void> {
    const { store, metrics } = this.deps;
    metrics.writeConflicts += 1;
    const stored = await store.ballsSince(this.matchId, this.lastSeq, CATCH_UP_LIMIT);
    for (const ball of stored) {
      this.passOn(ball);
      this.deps.afterBall?.(ball);
    }
    this.nextAt = this.dueAfterOthers();
  }

  /** A ball that another server has bowled and stored. Our fans get it at once. */
  async follow(ball: Ball): Promise<void> {
    while (this.inFlight) await this.inFlight; // our own beat may be after the same seq
    if (ball.seq < this.lastSeq) return;
    const missedSome = ball.seq > this.lastSeq + 1;
    if (ball.seq === this.lastSeq + 1) {
      this.pending = null;
      this.forced = undefined;
      this.passOn(ball);
    }
    // if we missed some we go now: the database turns our ball down and hands us theirs
    this.nextAt = missedSome ? performance.now() : this.dueAfterOthers();
    this.schedule();
  }

  /** Shows a ball that is stored already to our fans, and moves our match on to it. */
  private passOn(ball: Ball): void {
    let from = this.state;
    if (ball.instance !== from.instance) {
      from = newMatch(this.matchId, ball.instance);
      this.restartRequested = false;
    }
    const state = this.replayAll(from, [ball]);
    this.deps.hub.publish(ball);
    this.advance(ball, state);
  }

  /** Moves to the state after a published ball. */
  private advance(ball: Ball, state: EngineState): void {
    this.state = state;
    this.lastSeq = ball.seq;
    this.lastBall = ball;
    this.lastBallAt = Date.now();
    if (state.inningsOver) this.announceEnd(ball, state);
  }

  /** Only to the fans here, because every server follows the match and says this by itself. */
  private announceEnd(ball: Ball, state: EngineState): void {
    const { hub } = this.deps;
    const { instance, innings } = ball;
    const { runs, wickets, overs } = ball.score;
    hub.deliver(this.matchId, { type: 'innings_end', instance, innings, runs, wickets, overs });
    if (state.result === null) return;
    hub.deliver(this.matchId, { type: 'match_end', instance, result: state.result });
    if (!this.loops) this.running = false;
  }

  private startNextMatch(): void {
    const instance = this.state.instance + 1;
    if (this.state.result === null) {
      const { instance: abandoned } = this.state;
      this.deps.hub.broadcast(this.matchId, {
        type: 'match_end',
        instance: abandoned,
        result: 'No result',
      });
    }
    this.state = newMatch(this.matchId, instance);
    this.rng = createRng(this.deps.seed + instance);
    this.pending = null;
    this.restartRequested = false;
  }

  // --- admin controls --------------------------------------------------------------------

  /** Pausing is temporary, so nobody ever finds the demo left stopped. */
  pause(): void {
    this.paused = true;
    clearTimeout(this.timer);
    clearTimeout(this.autoResume);
    this.autoResume = setTimeout(() => this.resume(), PAUSE_MS);
  }

  resume(): void {
    clearTimeout(this.autoResume);
    if (!this.paused) return;
    this.paused = false;
    this.nextAt = performance.now();
    this.schedule();
  }

  /** Temporary too: after five minutes the match is back at its usual speed. */
  setSpeed(ballMs: number): void {
    clearTimeout(this.speedReset);
    if (ballMs !== this.usualMs) {
      this.speedReset = setTimeout(() => this.setSpeed(this.usualMs), ODD_SPEED_MS);
    }
    this.ballMs = ballMs;
    this.nextAt = Math.min(this.nextAt, performance.now() + ballMs);
    this.schedule();
  }

  /** Decides the next ball. */
  inject(outcome: Outcome): void {
    this.forced = outcome;
  }

  /** Abandons this match. The next beat starts a new one. */
  restart(): void {
    this.restartRequested = true;
    this.start();
  }

  // --- views -----------------------------------------------------------------------------

  private isFinished(): boolean {
    return this.state.result !== null && !this.loops && !this.restartRequested;
  }

  status() {
    return {
      status: this.isFinished() ? ('completed' as const) : ('live' as const),
      instance: this.state.instance,
      innings: this.state.innings,
      lastSeq: this.lastSeq,
      ballMs: this.ballMs,
      paused: this.paused,
      lastBallAgoMs: this.lastBallAt === null ? null : Date.now() - this.lastBallAt,
    };
  }

  /** The over fans can call now. Before a match has bowled a ball, that is its first over. */
  openWindow(): OverId {
    const { instance } = this.state;
    return this.lastBall?.instance === instance
      ? openOver(this.lastBall)
      : { instance, innings: 1, over: 0 };
  }

  summary(): MatchSummary {
    const { instance, innings, score, firstInnings, batting, result } = this.state;
    const { title, teamA, teamB } = headerFor(instance, 'live');
    const { innings: nextInnings, over } = this.openWindow();
    return {
      id: this.matchId,
      title,
      status: this.status().status,
      instance,
      teams: { a: teamA, b: teamB },
      battingTeam: batting.code,
      innings,
      score,
      firstInnings,
      target: score.target,
      lastSeq: this.lastSeq,
      ballMs: this.ballMs,
      paused: this.paused,
      result,
      predictionWindow: { innings: nextInnings, over, locksWhen: 'first ball of this over' },
    };
  }
}
