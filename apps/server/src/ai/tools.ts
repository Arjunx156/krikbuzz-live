import {
  addToCards,
  describeResult,
  endsOver,
  formatOvers,
  howOut,
  inningsIsOver,
  projectedScore,
  runRate,
  TEAM_NAMES,
  totalRuns,
  type Ball,
  type BatterLine,
  type BowlerLine,
  type Scorecard,
} from '@krikbuzz/shared';
import { z } from 'zod';
import { fixture } from '../sim/players';
import type { ToolSpec } from './llm';

/** One match as the AI may see it: its stored balls, and the cards added up from them. */
export interface MatchView {
  /** Oldest first, this match only. */
  balls: Ball[];
  cards: Scorecard[];
  last: Ball;
  /** Everyone in both teams, whether or not they have batted or bowled yet. */
  squads: string[];
}

/** Keeps only the newest match, so an answer can never mix in the one before. */
export function viewOf(recent: Ball[]): MatchView | null {
  const last = recent.at(-1);
  if (!last) return null;
  const balls = recent.filter((ball) => ball.instance === last.instance);
  const squads = squadsOf(last.instance);
  return { balls, cards: balls.reduce<Scorecard[]>(addToCards, []), last, squads };
}

export function squadsOf(instance: number): string[] {
  const { batFirst, bowlFirst } = fixture(instance);
  return [...batFirst.players, ...bowlFirst.players].map((player) => player.name);
}

const teamName = (code: string) => TEAM_NAMES[code] ?? code;
const perBall = (runs: number, balls: number) =>
  balls === 0 ? 0 : Math.round((runs / balls) * 1000) / 10;

const totalOf = (card: Scorecard) => ({
  team: teamName(card.battingTeam),
  runs: card.runs,
  wickets: card.wickets,
  overs: formatOvers(card.legalBalls),
});

const batterFacts = ({ name, runs, balls, fours, sixes, out }: BatterLine, card: Scorecard) => ({
  name,
  team: teamName(card.battingTeam),
  runs,
  balls,
  fours,
  sixes,
  strikeRate: perBall(runs, balls),
  howOut: out ? howOut(out, out.bowler) : 'not out',
});

const bowlerFacts = (line: BowlerLine, card: Scorecard) => ({
  name: line.name,
  team: teamName(card.bowlingTeam),
  overs: formatOvers(line.legalBalls),
  maidens: line.maidens,
  runs: line.runs,
  wickets: line.wickets,
  economy: runRate(line.runs, line.legalBalls),
});

const innings = z.object({
  innings: z
    .union([z.literal(1), z.literal(2)])
    .optional()
    .describe('1 or 2. Leave it out for the innings being played now.'),
});
const eitherInnings = z.object({
  innings: z
    .union([z.literal(1), z.literal(2)])
    .optional()
    .describe('1 or 2. Leave it out for the whole match.'),
});
const nothing = z.object({});

const cardOf = (view: MatchView, which?: number) =>
  which === undefined ? view.cards.at(-1)! : view.cards.find((card) => card.innings === which);
const cardsOf = (view: MatchView, which?: number) =>
  view.cards.filter((card) => which === undefined || card.innings === which);

const NOT_PLAYED = { found: false, note: 'That innings has not been played yet.' };
const NOT_BOWLED = { found: false, note: 'That over has not been bowled yet.' };

/** A tool: what the model reads about it, what it may pass, and what it gets back. */
function tool<Args extends z.ZodType, Result>(
  description: string,
  args: Args,
  run: (view: MatchView, args: z.infer<Args>) => Result,
) {
  return { description, args, run };
}

/** Everything the AI can find out. All of it is read-only and comes from the stored balls. */
export const tools = {
  get_scoreboard: tool('Score, overs, rates, target and result now.', nothing, (view) => {
    const { last, cards } = view;
    const { score, battingTeam, bowlingTeam } = last;
    const batting = teamName(battingTeam);
    const bowling = teamName(bowlingTeam);
    const over = inningsIsOver(score);
    return {
      innings: last.innings,
      battingTeam: batting,
      bowlingTeam: bowling,
      runs: score.runs,
      wickets: score.wickets,
      overs: score.overs,
      runRate: score.runRate,
      target: score.target,
      runsNeeded: score.target === null ? null : Math.max(0, score.target - score.runs),
      requiredRate: score.requiredRate,
      ballsLeft: score.ballsLeft,
      result: over && last.innings === 2 ? describeResult(score, batting, bowling) : null,
      firstInnings: last.innings === 2 ? totalOf(cards[0]!) : null,
    };
  }),

  get_batting_card: tool('Every batter so far in an innings.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    return card ? card.batting.map((line) => batterFacts(line, card)) : NOT_PLAYED;
  }),

  get_bowling_card: tool('Every bowler so far in an innings.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    return card ? card.bowling.map((line) => bowlerFacts(line, card)) : NOT_PLAYED;
  }),

  get_top_scorer: tool('The batter with the most runs.', eitherInnings, (view, args) => {
    const lines = cardsOf(view, args.innings).flatMap((card) =>
      card.batting.map((line) => batterFacts(line, card)),
    );
    // level on runs: fewer balls is better
    return lines.sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ?? NOT_PLAYED;
  }),

  get_top_wicket_taker: tool('The bowler with the best figures.', eitherInnings, (view, args) => {
    const lines = cardsOf(view, args.innings).flatMap((card) =>
      card.bowling.map((line) => bowlerFacts(line, card)),
    );
    return lines.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ?? NOT_PLAYED;
  }),

  get_over_summary: tool(
    'What happened in one over.',
    innings.extend({ over: z.number().int().min(1).max(20).describe('Counted from 1.') }),
    (view, args) => {
      const card = cardOf(view, args.innings);
      const over = card?.overs.find((line) => line.over === args.over - 1);
      if (!card || !over) return NOT_BOWLED;
      const balls = view.balls.filter(
        (ball) => ball.innings === card.innings && ball.over === over.over,
      );
      return {
        over: args.over,
        bowler: balls[0]!.bowler,
        runs: over.runs,
        wickets: over.wickets,
        balls: over.events,
        out: balls.flatMap((ball) => ball.wicket?.playerOut ?? []),
        finished: endsOver(balls.at(-1)!),
      };
    },
  ),

  get_partnership: tool('The two batters in now and their stand.', nothing, (view) => {
    const card = view.cards.at(-1)!;
    const batters = card.batting.filter((line) => !line.out).map((line) => line.name);
    return { batters, ...card.partnership };
  }),

  get_recent_balls: tool(
    'The latest balls, newest first.',
    z.object({ n: z.number().int().min(1).max(30) }),
    (view, { n }) =>
      view.balls
        .slice(-n)
        .reverse()
        .map((ball) => ({
          ball: ball.display,
          batter: ball.batter,
          bowler: ball.bowler,
          event: ball.event,
          runs: totalRuns(ball),
        })),
  ),

  get_player: tool(
    'One player: batting and bowling in this match.',
    z.object({ name: z.string().max(60) }),
    (view, args) => {
      const name = findPlayer(view, args.name);
      if (!name) return { found: false, note: 'Nobody by that name is playing in this match.' };
      const batted = view.cards.flatMap((card) =>
        card.batting.filter((line) => line.name === name).map((line) => batterFacts(line, card)),
      );
      const bowled = view.cards.flatMap((card) =>
        card.bowling.filter((line) => line.name === name).map((line) => bowlerFacts(line, card)),
      );
      return { name, batting: batted[0] ?? null, bowling: bowled[0] ?? null };
    },
  ),

  get_extras: tool('Extras given away in an innings.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    if (!card) return NOT_PLAYED;
    const total = Object.values(card.extras).reduce((sum, n) => sum + n, 0);
    return { ...card.extras, total };
  }),

  get_boundaries: tool('Fours and sixes hit.', eitherInnings, (view, args) => {
    const teams = cardsOf(view, args.innings).map((card) => ({
      team: teamName(card.battingTeam),
      fours: card.batting.reduce((sum, line) => sum + line.fours, 0),
      sixes: card.batting.reduce((sum, line) => sum + line.sixes, 0),
    }));
    return {
      teams,
      fours: teams.reduce((sum, team) => sum + team.fours, 0),
      sixes: teams.reduce((sum, team) => sum + team.sixes, 0),
    };
  }),

  get_fall_of_wickets: tool('When each wicket fell.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    return card ? card.fallOfWickets : NOT_PLAYED;
  }),

  get_projection: tool('First innings total at the current run rate.', nothing, ({ last }) => {
    if (last.innings === 2) return { found: false, note: 'The second innings has a target.' };
    const { runs, legalBalls, runRate: rate } = last.score;
    return { projectedTotal: projectedScore(runs, legalBalls), atRunRate: rate };
  }),
};

export type ToolName = keyof typeof tools;

/** One lookup and what it found. Shown to the fan as the working behind an answer. */
export interface Source {
  tool: string;
  args: unknown;
  result: unknown;
}

/** Runs a lookup a model asked for. The name and arguments can be anything, so both are checked. */
export function runTool(view: MatchView, name: string, json: string): Source {
  const found = Object.hasOwn(tools, name) ? tools[name as ToolName] : null;
  const args = found?.args.safeParse(parseJson(json));
  if (!found || !args?.success) return { tool: name, args: null, result: { error: 'bad call' } };
  const run = found.run as (view: MatchView, args: unknown) => unknown;
  return { tool: name, args: args.data, result: run(view, args.data) };
}

function parseJson(json: string): unknown {
  try {
    return JSON.parse(json || '{}');
  } catch {
    return null;
  }
}

/** The same list, in the form a model reads. */
export const toolSpecs: ToolSpec[] = Object.entries(tools).map(([name, { description, args }]) => ({
  type: 'function',
  function: { name, description, parameters: z.toJSONSchema(args) },
}));

/** Finds the player somebody means from part of a name, allowing a typo or two. */
export function findPlayer({ squads }: MatchView, text: string): string | null {
  const words = text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2);
  let best: { name: string; score: number } | null = null;
  for (const name of squads) {
    // a surname says more than a first name, and an exact match more than a close one
    const [first = '', last = ''] = name.toLowerCase().split(' ');
    const score = match(words, last) * 2 + match(words, first);
    if (score > 0 && score > (best?.score ?? 0)) best = { name, score };
  }
  return best?.name ?? null;
}

function match(words: string[], part: string): number {
  if (words.includes(part)) return 2;
  const close = (word: string) =>
    word.length > 4 && editDistance(word, part) <= (part.length > 6 ? 2 : 1);
  return words.some(close) ? 1 : 0;
}

/** Letters to add, drop or change to turn one word into the other. */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(swap, row[j]! + 1, next[j - 1]! + 1));
    }
    row = next;
  }
  return row[b.length]!;
}
