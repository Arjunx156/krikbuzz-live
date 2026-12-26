import { inningsIsOver, plural, type Ball } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Hub } from '../realtime/hub';
import { isGrounded } from './grounding';
import { jsonIn, type Llm } from './llm';
import { SUMMARY } from './prompts';
import { tools } from './tools';
import { viewOf, type MatchView } from './view';

const TIMEOUT_MS = 6_000;
/** Two matches, so the result of the last one still has its highlights. */
const KEEP = 4;

export interface InningsHighlights {
  instance: number;
  innings: 1 | 2;
  highlights: string[];
}

/** Three lines about each finished innings. Code picks what matters; the model only words it. */
export class Highlights {
  private readonly done = new Map<string, InningsHighlights[]>();

  constructor(
    private readonly llm: Llm,
    private readonly hub: Hub,
    private readonly log: FastifyBaseLogger,
  ) {}

  of(matchId: string): InningsHighlights[] {
    return this.done.get(matchId) ?? [];
  }

  forget(matchId: string): void {
    this.done.delete(matchId);
  }

  /** After a restart: our own words for innings that ended before it, without using up any calls. */
  restore(matchId: string): void {
    const balls = this.hub.recentBalls(matchId);
    for (const [i, last] of balls.entries()) {
      if (!inningsIsOver(last.score)) continue;
      const view = viewOf(balls.slice(0, i + 1));
      // the start of the oldest match may have dropped out of memory
      if (view && view.balls[0]!.display <= '0.1') {
        const { instance, innings } = last;
        this.keep(matchId, { instance, innings, highlights: factsAbout(view).map(ourWords) });
      }
    }
  }

  async afterBall(ball: Ball): Promise<void> {
    if (!inningsIsOver(ball.score)) return;
    const { matchId, instance, innings } = ball;
    const view = viewOf(this.hub.recentBalls(matchId));
    if (!view) return;
    const facts = factsAbout(view);
    // with nobody watching, the calls are better kept for when somebody is
    const highlights = this.hub.isWatched(matchId)
      ? await this.write(facts, view.squads)
      : facts.map(ourWords);
    this.keep(matchId, { instance, innings, highlights });
    this.hub.broadcast(matchId, { type: 'innings_summary', instance, innings, highlights });
  }

  /** Also run when another server has written them. */
  keep(matchId: string, { instance, innings, highlights }: InningsHighlights): void {
    this.done.set(matchId, [...this.of(matchId), { instance, innings, highlights }].slice(-KEEP));
  }

  /** Each line is checked against its own fact, and one that fails is replaced by our wording. */
  private async write(facts: Fact[], squads: string[]): Promise<string[]> {
    const reply = await this.llm.complete({
      purpose: 'summary',
      temperature: 0.5,
      timeoutMs: TIMEOUT_MS,
      messages: [
        { role: 'system', content: SUMMARY },
        { role: 'user', content: `FACTS: ${JSON.stringify(facts)}` },
      ],
    });
    const written = (jsonIn(reply?.text ?? '') as { highlights?: unknown } | null)?.highlights;
    const lines: unknown[] = Array.isArray(written) ? written : [];
    return facts.map((fact, i) => {
      const line = lines[i];
      if (typeof line === 'string' && line && isGrounded(line, fact, squads)) return line;
      if (line !== undefined) this.log.info({ line }, 'highlight_rejected');
      return ourWords(fact);
    });
  }
}

type Fact =
  | { type: 'top scorer'; name: string; runs: number; balls: number }
  | { type: 'best bowling'; name: string; wickets: number; runs: number; overs: string }
  | { type: 'biggest over'; over: number; runs: number };

/** The best batter, the best bowler and the biggest over of the innings that has just ended. */
function factsAbout(view: MatchView): Fact[] {
  const { innings } = view.last;
  const scorer = tools.get_top_scorer.run(view, { innings });
  const bowler = tools.get_top_wicket_taker.run(view, { innings });
  const overs = view.cards.at(-1)!.overs;
  const biggest = overs.reduce((best, over) => (over.runs > best.runs ? over : best));
  const facts: Fact[] = [];
  if ('name' in scorer) {
    facts.push({ type: 'top scorer', ...pick(scorer, 'name', 'runs', 'balls') });
  }
  if ('name' in bowler) {
    facts.push({ type: 'best bowling', ...pick(bowler, 'name', 'wickets', 'runs', 'overs') });
  }
  return [...facts, { type: 'biggest over', over: biggest.over + 1, runs: biggest.runs }];
}

function pick<T, K extends keyof T>(from: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((key) => [key, from[key]])) as Pick<T, K>;
}

function ourWords(fact: Fact): string {
  switch (fact.type) {
    case 'top scorer':
      return `${fact.name} top scored with ${fact.runs} from ${plural(fact.balls, 'ball')}.`;
    case 'best bowling':
      return fact.wickets === 0
        ? `${fact.name} was the tightest bowler: ${plural(fact.runs, 'run')} in ${fact.overs} overs.`
        : `${fact.name} took ${plural(fact.wickets, 'wicket')} for ${fact.runs} in ${fact.overs} overs.`;
    case 'biggest over':
      return `Over ${fact.over} was the big one, worth ${plural(fact.runs, 'run')}.`;
  }
}
