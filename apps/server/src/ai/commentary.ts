import { endsOver, type Ball, type CommentarySource } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { CommentaryLine, Store } from '../db/queries';
import type { Metrics } from '../metrics/metrics';
import type { Hub } from '../realtime/hub';
import { factsAbout, type BallFacts } from './ballFacts';
import { addsSomething, isFair } from './claims';
import { jsonIn, type Llm } from './llm';
import { phraseFor } from './phrases';
import { COMMENTARY } from './prompts';
import { squadsOf } from './tools';

/** Free tiers allow about one call for every three balls, so the model writes three at a time. */
const BATCH = 3;
/** Nobody waits longer than this for a line, even if the match has been paused. */
const MAX_WAIT_MS = 6_000;
const TIMEOUT_MS = 5_000;
/** The model sees the last few lines, so it does not say the same thing again. */
const LATELY = 4;

interface Job {
  ball: Ball;
  /** Worked out when the ball was bowled. By the time a model reads it, the match has moved on. */
  facts: BallFacts;
}

/**
 * One line for every ball. Our own lines go out inside the ball. A model's line follows a few
 * seconds later, so however slow a model is, the score never waits for it.
 */
export class Commentator {
  private readonly waiting = new Map<string, { jobs: Job[]; timer?: NodeJS.Timeout }>();
  private readonly lately = new Map<string, string[]>();

  constructor(
    private readonly llm: Llm,
    private readonly store: Store,
    private readonly hub: Hub,
    private readonly metrics: Metrics,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** Our own line for a ball that is about to go out, or null if a model is going to write it. */
  lineFor(ball: Ball): string | null {
    const facts = this.factsOf(ball);
    return this.isForModel(ball, facts) ? null : phraseFor(facts);
  }

  /** Once the ball is out: saves the line that went with it, or lines the ball up for a model. */
  afterBall(ball: Ball): void {
    const { matchId } = ball;
    if (ball.commentary !== null) {
      this.remember(matchId, ball.commentary);
      void this.save(ball, { text: ball.commentary, source: 'template' });
      return;
    }
    const facts = this.factsOf(ball);
    if (!this.isForModel(ball, facts)) {
      void this.publish(ball, ourOwn(facts));
      return;
    }
    const batch = this.waiting.get(matchId) ?? { jobs: [] };
    batch.jobs.push({ ball, facts });
    this.waiting.set(matchId, batch);
    if (batch.jobs.length >= BATCH || isBig(facts) || endsOver(ball)) this.flush(matchId);
    else batch.timer ??= setTimeout(() => this.flush(matchId), MAX_WAIT_MS);
  }

  /** The balls in memory end with this one if it is out already, and just before it if not. */
  private factsOf(ball: Ball): BallFacts {
    const recent = this.hub.recentBalls(ball.matchId);
    return factsAbout(ball, recent.at(-1)?.seq === ball.seq ? recent : [...recent, ball]);
  }

  private isForModel({ matchId }: Ball, facts: BallFacts): boolean {
    return this.hub.isWatched(matchId) && this.llm.canComment(isBig(facts));
  }

  private flush(matchId: string): void {
    const batch = this.waiting.get(matchId);
    if (!batch) return;
    clearTimeout(batch.timer);
    this.waiting.delete(matchId);
    void this.write(matchId, batch.jobs);
  }

  private async write(matchId: string, jobs: Job[]): Promise<void> {
    const reply = await this.llm.complete({
      purpose: 'commentary',
      temperature: 0.8,
      timeoutMs: TIMEOUT_MS,
      messages: [
        { role: 'system', content: COMMENTARY },
        {
          role: 'user',
          content: JSON.stringify({
            lately: this.lately.get(matchId) ?? [],
            deliveries: jobs.map((job) => job.facts),
          }),
        },
      ],
    });
    const lines = reply ? linesIn(reply.text) : new Map<number, string>();
    for (const { ball, facts } of jobs) {
      const text = lines.get(ball.seq);
      const isGood =
        text !== undefined &&
        isFair(text, facts, squadsOf(ball.instance)) &&
        addsSomething(text, facts);
      if (text !== undefined && !isGood) {
        this.metrics.commentary.rejected += 1;
        this.log.info({ seq: ball.seq, text }, 'commentary_rejected');
      }
      const { provider, latencyMs } = reply ?? {};
      await this.publish(
        ball,
        isGood ? { text, source: 'llm', provider, latencyMs } : ourOwn(facts),
      );
    }
  }

  /** Stored first, like a ball, so a fan who joins now gets the line one way or the other. */
  private async publish(ball: Ball, line: Line): Promise<void> {
    if (!(await this.save(ball, line))) return;
    this.remember(ball.matchId, line.text);
    this.hub.addCommentary(ball.matchId, ball.seq, line.text, line.source);
  }

  private async save({ matchId, seq }: Ball, line: Line): Promise<boolean> {
    const { text, source, provider = null, latencyMs = null } = line;
    const row: CommentaryLine = { seq, text, source, provider, latencyMs };
    try {
      await this.store.addCommentary(matchId, row);
    } catch (err) {
      this.log.warn({ err, seq }, 'commentary_not_saved');
      return false;
    }
    this.metrics.commentary[source] += 1;
    return true;
  }

  private remember(matchId: string, text: string): void {
    this.lately.set(matchId, [...(this.lately.get(matchId) ?? []), text].slice(-LATELY));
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

const ourOwn = (facts: BallFacts): Line => ({ text: phraseFor(facts), source: 'template' });

/** The balls people remember. They get a model's line even when the day's calls are running low. */
const isBig = ({ out, offTheBat, milestone, inningsEnds }: BallFacts): boolean =>
  Boolean(out ?? milestone ?? inningsEnds) || offTheBat === 6;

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
