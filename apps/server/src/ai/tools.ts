import {
  describeResult,
  endsOver,
  howOutInWords,
  inningsIsOver,
  onStrike,
  projectedScore,
  totalRuns,
  WICKETS_PER_INNINGS,
  type Ball,
} from '@krikbuzz/shared';
import { z } from 'zod';
import type { ToolSpec } from './llm';
import { findPlayer } from './names';
import { RECORDS, type RecordOf } from './records';
import {
  allBatters,
  allBowlers,
  ballFacts,
  ballsOf,
  batterFacts,
  bowlerFacts,
  cardOf,
  cardsOf,
  shortly,
  standFacts,
  teamName,
  teamOf,
  teamsOf,
  totalOf,
  type MatchView,
  type Which,
} from './view';

/** Some models send null for what they mean to leave out, and Groq turns that away unless we allow it. */
const inningsOr = (otherwise: string) =>
  z.object({
    innings: z.literal([1, 2]).nullish().describe(`Leave it out for ${otherwise}.`),
  });
const innings = inningsOr('the innings being played now');
const eitherInnings = inningsOr('the whole match');
const nothing = z.object({});

const NOT_PLAYED = { found: false, note: 'That innings has not been played yet.' };
const NOT_BOWLED = { found: false, note: 'That over has not been bowled yet.' };

/** The innings that has bowled an over: the one asked for, or the newest that got that far. */
const cardWithOver = (view: MatchView, over: number, which: Which) =>
  cardsOf(view, which).findLast((card) => card.overs.some((line) => line.over === over - 1));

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
      wicketsLeft: WICKETS_PER_INNINGS - score.wickets,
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

  get_squads: tool('Everybody in both teams.', nothing, (view) => teamsOf(view.last.instance)),

  get_batting_card: tool('Every batter so far in an innings, in order.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    if (!card) return NOT_PLAYED;
    return card.batting.map((line, i) => ({ place: i + 1, ...batterFacts(line, card) }));
  }),

  get_bowling_card: tool('Every bowler so far in an innings, in order.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    return card ? card.bowling.map((line) => bowlerFacts(line, card)) : NOT_PLAYED;
  }),

  get_top_scorer: tool('The batter with the most runs.', eitherInnings, (view, args) => {
    // level on runs: fewer balls is better
    const best = allBatters(view, args.innings).sort(
      (a, b) => b.runs - a.runs || a.balls - b.balls,
    );
    return best[0] ?? NOT_PLAYED;
  }),

  get_top_wicket_taker: tool('The bowler with the best figures.', eitherInnings, (view, args) => {
    const best = allBowlers(view, args.innings).sort(
      (a, b) => b.wickets - a.wickets || a.runs - b.runs,
    );
    return best[0] ?? NOT_PLAYED;
  }),

  get_record: tool(
    'Who or what has the most of something, more than one when level. Every maiden or duck.',
    eitherInnings.extend({ of: z.enum(Object.keys(RECORDS) as [RecordOf, ...RecordOf[]]) }),
    (view, { of, innings: which }) => {
      const best = RECORDS[of](view, which);
      return best.length > 0 ? best : { found: false, note: 'Nobody so far.' };
    },
  ),

  get_milestones: tool(
    'Batters who have reached 50 or 100.',
    eitherInnings.extend({ runs: z.literal([50, 100]) }),
    (view, { runs, innings: which }) => {
      const batters = allBatters(view, which).sort((a, b) => b.runs - a.runs);
      return {
        reached: runs,
        by: batters.filter((batter) => batter.runs >= runs),
        highest: batters[0] ?? null,
      };
    },
  ),

  get_over_summary: tool(
    'What happened in one over.',
    eitherInnings.extend({ over: z.number().int().min(1).max(20).describe('Counted from 1.') }),
    (view, args) => {
      const card = cardWithOver(view, args.over, args.innings);
      const over = card?.overs.find((line) => line.over === args.over - 1);
      if (!card || !over) return NOT_BOWLED;
      const balls = ballsOf(view, card, over.over, over.over);
      return {
        team: teamName(card.battingTeam),
        over: args.over,
        bowler: balls[0]!.bowler,
        runs: over.runs,
        wickets: over.wickets,
        balls: balls.map(shortly),
        out: balls.flatMap((ball) => ball.wicket?.playerOut ?? []),
        finished: endsOver(balls.at(-1)!),
      };
    },
  ),

  get_overs: tool(
    'Runs and wickets in several overs in a row, and the score after them.',
    innings.extend({
      from: z.number().int().min(1).max(20).describe('The first over, counted from 1.'),
      to: z.number().int().min(1).max(20),
    }),
    (view, args) => {
      const card = cardOf(view, args.innings);
      const balls = card ? ballsOf(view, card, args.from - 1, args.to - 1) : [];
      const last = balls.at(-1);
      if (!card || !last) return NOT_BOWLED;
      return {
        team: teamName(card.battingTeam),
        from: args.from,
        to: last.over + 1,
        runs: balls.reduce((sum, ball) => sum + totalRuns(ball), 0),
        wickets: balls.filter((ball) => ball.wicket).length,
        fours: balls.filter((ball) => ball.runsBat === 4).length,
        sixes: balls.filter((ball) => ball.runsBat === 6).length,
        scoreAfter: `${last.score.runs}/${last.score.wickets}`,
        oversAfter: last.score.overs,
      };
    },
  ),

  get_partnership: tool('The two batters in now and their stand.', nothing, (view) => {
    const card = view.cards.at(-1)!;
    const stand = card.partnerships.at(-1)!;
    const facing = onStrike(view.last);
    if (stand.open) return { ...standFacts(stand, card), onStrike: facing };
    // one of the pair is out, and nobody knows who comes in before they face a ball
    const left = stand.batters.filter((name) => name !== view.last.wicket?.playerOut);
    return { team: teamName(card.battingTeam), batters: left, runs: 0, balls: 0, onStrike: facing };
  }),

  get_partnerships: tool('Every partnership of an innings, in order.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    return card ? card.partnerships.map((stand) => standFacts(stand, card)) : NOT_PLAYED;
  }),

  get_recent_balls: tool(
    'The latest balls, newest first.',
    z.object({ n: z.number().int().min(1).max(30) }),
    (view, { n }) => {
      const balls = view.balls.slice(-n).reverse();
      return {
        runs: balls.reduce((sum, ball) => sum + totalRuns(ball), 0),
        wickets: balls.filter((ball) => ball.wicket).length,
        balls: balls.map(ballFacts),
      };
    },
  ),

  get_last: tool(
    'The last ball that was a four, a six, either of them, or a wicket.',
    z.object({ kind: z.enum(['four', 'six', 'boundary', 'wicket']) }),
    (view, { kind }) => {
      const isIt = {
        four: (ball: Ball) => ball.runsBat === 4,
        six: (ball: Ball) => ball.runsBat === 6,
        boundary: (ball: Ball) => ball.runsBat === 4 || ball.runsBat === 6,
        wicket: (ball: Ball) => ball.wicket !== null,
      }[kind];
      const ball = view.balls.findLast(isIt);
      return ball ? ballFacts(ball) : { found: false, note: `There has been no ${kind} yet.` };
    },
  ),

  get_player: tool(
    'One player: batting and bowling in this match.',
    z.object({ name: z.string().max(60) }),
    (view, args) => {
      const name = findPlayer(args.name, view.squads);
      if (!name) return { found: false, note: 'Nobody by that name is playing in this match.' };
      const wickets = view.cards.flatMap((card) => card.fallOfWickets);
      return {
        name,
        team: teamOf(view.last.instance, name),
        batting: allBatters(view).find((line) => line.name === name) ?? null,
        bowling: allBowlers(view).find((line) => line.name === name) ?? null,
        whenOut: wickets.find((wicket) => wicket.player === name) ?? null,
      };
    },
  ),

  get_extras: tool('Extras given away in an innings.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    if (!card) return NOT_PLAYED;
    const total = Object.values(card.extras).reduce((sum, n) => sum + n, 0);
    return { ...card.extras, total };
  }),

  get_boundaries: tool('Fours, sixes and dot balls so far.', eitherInnings, (view, args) => {
    const teams = cardsOf(view, args.innings).map((card) => ({
      team: teamName(card.battingTeam),
      fours: card.batting.reduce((sum, line) => sum + line.fours, 0),
      sixes: card.batting.reduce((sum, line) => sum + line.sixes, 0),
      dots: card.overs.flatMap((over) => over.events).filter((event) => event === 'dot').length,
    }));
    const total = (of: 'fours' | 'sixes' | 'dots') =>
      teams.reduce((sum, team) => sum + team[of], 0);
    return { teams, fours: total('fours'), sixes: total('sixes'), dots: total('dots') };
  }),

  get_fall_of_wickets: tool('When each wicket fell, and how.', innings, (view, args) => {
    const card = cardOf(view, args.innings);
    if (!card) return NOT_PLAYED;
    return card.fallOfWickets.map((fell) => {
      const { out } = card.batting.find((line) => line.name === fell.player)!;
      const team = teamName(card.battingTeam);
      return { ...fell, team, bowler: out!.bowler, howOut: howOutInWords(out!, out!.bowler) };
    });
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

/** The same list, in the form a model reads. Every word of it costs tokens on every question. */
export const toolSpecs: ToolSpec[] = Object.entries(tools).map(([name, { description, args }]) => {
  const { type, properties, required } = z.toJSONSchema(args);
  return {
    type: 'function',
    function: { name, description, parameters: { type, properties, required } },
  };
});
