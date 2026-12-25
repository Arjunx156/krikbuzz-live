import {
  describeResult,
  endsOver,
  inningsIsOver,
  plural,
  TEAM_NAMES,
  totalRuns,
  WICKETS_PER_INNINGS,
  type Ball,
  type WicketKind,
} from '@krikbuzz/shared';
import { isKeeper } from '../sim/players';
import { whereItWent } from './field';
import { viewOf } from './tools';

/** Close enough to the end of a chase for every ball to be about what is still needed. */
const TENSE_BALLS = 24;

/**
 * One ball, as commentary may speak of it. What a line does not need is left out, because what a
 * model is not told it cannot get wrong.
 */
export interface BallFacts {
  id: number;
  batter: string;
  bowler: string;
  what: string;
  runs: number;
  offTheBat: number;
  went?: string;
  freeHit?: true;
  out?: { player: string; how: string; fielder?: string };
  /** The batter's own score, when they get out or reach fifty or a hundred. */
  batterNow?: string;
  milestone?: 50 | 100;
  overEnds?: { over: number; runs: number; wickets: number; maiden?: true };
  score?: string;
  chase?: { team: string; runsNeeded: number; ballsLeft: number };
  inningsEnds?: 'all out' | 'no overs left' | 'target reached';
  matchResult?: string;
}

const WHAT: Record<Ball['event'], string> = {
  dot: 'no run',
  single: 'one run',
  double: 'two runs',
  triple: 'three runs',
  four: 'four',
  six: 'six',
  wide: 'wide',
  noball: 'no-ball',
  bye: 'bye',
  legbye: 'leg bye',
  wicket: 'wicket',
};
const HOW: Record<Exclude<WicketKind, 'caught'>, string> = {
  bowled: 'bowled',
  lbw: 'lbw',
  runout: 'run out',
  stumped: 'stumped',
};

function howOut({ wicket, bowler }: Ball): string {
  const { kind, fielder } = wicket!;
  if (kind !== 'caught') return HOW[kind];
  if (fielder === bowler) return 'caught and bowled';
  return isKeeper(fielder) ? 'caught behind' : 'caught';
}

export const surname = (name: string) => name.slice(name.lastIndexOf(' ') + 1);

/** `recent` must end with this ball. Any later one would put runs in here that came after it. */
export function factsAbout(ball: Ball, recent: Ball[]): BallFacts {
  const { seq, batter, bowler, event, runsBat, wicket, isFreeHit, score, innings } = ball;
  const card = viewOf(recent)!.cards.at(-1)!;
  const facts: BallFacts = {
    id: seq,
    batter: surname(batter),
    bowler: surname(bowler),
    what: WHAT[event],
    runs: totalRuns(ball),
    offTheBat: runsBat,
  };
  const went = whereItWent(ball);
  if (went) facts.went = went;
  if (isFreeHit) facts.freeHit = true;

  const scoreNow = `${score.runs} for ${score.wickets}`;
  const line = card.batting.find((row) => row.name === batter)!;
  const milestone = ([100, 50] as const).find((n) => line.runs >= n && line.runs - runsBat < n);
  if (milestone) {
    facts.milestone = milestone;
    facts.batterNow = `${line.runs} from ${plural(line.balls, 'ball')}`;
  }
  if (wicket) {
    const { playerOut, fielder } = wicket;
    const theirs = card.batting.find((row) => row.name === playerOut)!;
    facts.out = { player: surname(playerOut), how: howOut(ball) };
    if (fielder) facts.out.fielder = surname(fielder);
    facts.batterNow = `${theirs.runs} from ${plural(theirs.balls, 'ball')}`;
    facts.score = scoreNow;
  }
  if (endsOver(ball)) {
    const { over, runs, wickets, bowlerRuns } = card.overs.at(-1)!;
    facts.overEnds = { over: over + 1, runs, wickets };
    if (bowlerRuns === 0 && ball.ballInOver === 6) facts.overEnds.maiden = true;
    facts.score = scoreNow;
  }

  if (inningsIsOver(score)) {
    const teams = [ball.battingTeam, ball.bowlingTeam].map((code) => TEAM_NAMES[code] ?? code);
    facts.inningsEnds =
      score.target !== null && score.runs >= score.target
        ? 'target reached'
        : score.wickets === WICKETS_PER_INNINGS
          ? 'all out'
          : 'no overs left';
    if (innings === 2) facts.matchResult = describeResult(score, teams[0]!, teams[1]!);
  } else if (score.target !== null && (score.ballsLeft <= TENSE_BALLS || facts.score)) {
    facts.chase = {
      team: TEAM_NAMES[ball.battingTeam] ?? ball.battingTeam,
      runsNeeded: score.target - score.runs,
      ballsLeft: score.ballsLeft,
    };
  }
  return facts;
}
