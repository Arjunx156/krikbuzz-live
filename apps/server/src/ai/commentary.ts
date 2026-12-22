import { endsOver, howOut, totalRuns, type Ball, type CommentarySource } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { CommentaryLine, Store } from '../db/queries';
import type { Metrics } from '../metrics/metrics';
import type { Hub } from '../realtime/hub';
import { isGrounded } from './grounding';
import { jsonIn, type Llm } from './llm';
import { phraseFor } from './phrases';
import { COMMENTARY } from './prompts';
import { viewOf, type MatchView } from './tools';

/** Free tiers allow about one call for every three balls, so the model writes three at a time. */
const BATCH = 3;
/** Nobody waits longer than this for a line, even if the match has been paused. */
const MAX_WAIT_MS = 6_000;
const TIMEOUT_MS = 4_000;
const MAX_LENGTH = 200;

/** Things a commentator might say that the data cannot back up: feats, history and where it went. */
const UNPROVEN =
  /\b(hat-?tricks?|maiden|duck|in a row|consecutive|successive|back[- ]to[- ]back|record|career|season|tournament|debut|crowd|stands|weather|rain|pitch|covers?|mid-?(wicket|on|off)|long-?(on|off)|third man|fine leg|square leg|gully|slips?)\b/i;

/**
 * Writes one line for every ball. It runs after the ball has gone out to fans, so however slow a
 * model is, the score never waits for it.
 */
export class Commentator {
  private readonly waiting = new Map<string, { balls: Ball[]; timer?: NodeJS.Timeout }>();

  constructor(
    private readonly llm: Llm,
    private readonly store: Store,
    private readonly hub: Hub,
    private readonly metrics: Metrics,
    private readonly log: FastifyBaseLogger,
  ) {}

  afterBall(ball: Ball): void {
    const { matchId } = ball;
    // with nobody watching, or no calls left, our own phrases do the job at once
    if (!this.hub.isWatched(matchId) || !this.llm.canTry('commentary')) {
      void this.publish(ball, phrase(ball));
      return;
    }
    const batch = this.waiting.get(matchId) ?? { balls: [] };
    batch.balls.push(ball);
    this.waiting.set(matchId, batch);
    const isBig = ball.wicket !== null || ball.runsBat >= 4;
    if (batch.balls.length >= BATCH || isBig || endsOver(ball)) this.flush(matchId);
    else batch.timer ??= setTimeout(() => this.flush(matchId), MAX_WAIT_MS);
  }

  private flush(matchId: string): void {
    const batch = this.waiting.get(matchId);
    if (!batch) return;
    clearTimeout(batch.timer);
    this.waiting.delete(matchId);
    void this.write(matchId, batch.balls);
  }

  private async write(matchId: string, balls: Ball[]): Promise<void> {
    const view = viewOf(this.hub.recentBalls(matchId));
    const deliveries = balls.map((ball) => factsAbout(ball, view));
    const reply = await this.llm.complete({
      purpose: 'commentary',
      temperature: 0.8,
      timeoutMs: TIMEOUT_MS,
      messages: [
        { role: 'system', content: COMMENTARY },
        { role: 'user', content: `DELIVERIES: ${JSON.stringify(deliveries)}` },
      ],
    });
    const lines = reply ? linesIn(reply.text) : new Map<number, string>();
    for (const [i, ball] of balls.entries()) {
      const text = lines.get(ball.seq);
      const ok = text !== undefined && isFair(text, deliveries[i], view?.squads ?? []);
      if (text !== undefined && !ok) {
        this.metrics.commentary.rejected += 1;
        this.log.info({ seq: ball.seq, text }, 'commentary_rejected');
      }
      const { provider, latencyMs } = reply ?? {};
      const line = ok ? { text, source: 'llm' as const, provider, latencyMs } : phrase(ball);
      await this.publish(ball, line);
    }
  }

  /** Stored first, like a ball, so a fan who joins now gets the line one way or the other. */
  private async publish(ball: Ball, line: Line): Promise<void> {
    const { matchId, seq } = ball;
    const { text, source, provider = null, latencyMs = null } = line;
    const row: CommentaryLine = { seq, text, source, provider, latencyMs };
    try {
      await this.store.addCommentary(matchId, row);
    } catch (err) {
      this.log.warn({ err, seq }, 'commentary_not_saved');
      return;
    }
    this.hub.addCommentary(matchId, seq, text, source);
    this.metrics.commentary[source] += 1;
  }

  close(): void {
    for (const { timer } of this.waiting.values()) clearTimeout(timer);
    this.waiting.clear();
  }
}

interface Line {
  text: string;
  source: CommentarySource;
  provider?: string;
  latencyMs?: number;
}

const phrase = (ball: Ball): Line => ({ text: phraseFor(ball), source: 'template' });

/** Everything the model is told about a ball, and so everything it is allowed to say. */
export function factsAbout(ball: Ball, view: MatchView | null) {
  const { seq, batter, bowler, event, extra, wicket, isFreeHit, score } = ball;
  const batting = view?.cards.find((card) => card.innings === ball.innings)?.batting;
  const line = batting?.find((row) => row.name === batter);
  return {
    id: seq,
    batter,
    bowler,
    event,
    runs: totalRuns(ball),
    extra: extra?.type ?? null,
    wicket: wicket && {
      out: wicket.playerOut,
      how: howOut(wicket, bowler),
      fielder: wicket.fielder,
    },
    freeHit: isFreeHit,
    batterNow: line ? `${line.runs} off ${line.balls}` : null,
    score: `${score.runs}/${score.wickets}`,
    chase:
      score.target === null
        ? null
        : { runsNeeded: Math.max(0, score.target - score.runs), ballsLeft: score.ballsLeft },
  };
}

/** The id is for matching lines to balls. It is not a fact, so its digits do not count as known. */
export function isFair(text: string, facts: unknown, squads: string[]): boolean {
  const known = { ...(facts as object), id: null };
  return text.length <= MAX_LENGTH && !UNPROVEN.test(text) && isGrounded(text, known, squads);
}

/** Reads [{"id": 4127, "line": "..."}]. Anything else counts as no lines at all. */
function linesIn(text: string): Map<number, string> {
  const rows = jsonIn(text);
  const lines = new Map<number, string>();
  if (!Array.isArray(rows)) return lines;
  for (const row of rows as { id?: unknown; line?: unknown }[]) {
    if (typeof row?.line === 'string' && row.line.trim()) {
      lines.set(Number(row.id), row.line.trim());
    }
  }
  return lines;
}
