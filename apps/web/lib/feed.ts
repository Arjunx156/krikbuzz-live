import {
  battersCrossed,
  describeResult,
  howOut,
  inningsIsOver,
  plural,
  TEAM_NAMES,
  totalRuns,
  type Ball,
  type Score,
} from '@krikbuzz/shared';
import type { Scoreline } from './store';

const sameOver = (a: Ball, b: Ball) =>
  a.over === b.over && a.innings === b.innings && a.instance === b.instance;

/** One over of the feed. */
export interface FeedOver {
  key: string;
  /** Oldest first. */
  balls: Ball[];
  last: Ball;
  runs: number;
  wickets: number;
  /** What happened after it, if it was the last over of an innings or a match. */
  ending: string | null;
}

/** The feed, grouped into overs, newest over first. */
export function groupOvers(balls: Ball[]): FeedOver[] {
  const overs: FeedOver[] = [];
  for (const ball of balls) {
    let over = overs.at(-1);
    if (!over || !sameOver(over.last, ball)) {
      // an admin can start a new match before the old one has finished
      if (over && over.last.instance !== ball.instance) over.ending ??= 'Match stopped early';
      over = { key: `${ball.seq}`, balls: [], last: ball, runs: 0, wickets: 0, ending: null };
      overs.push(over);
    }
    over.balls.push(ball);
    over.last = ball;
    over.runs += totalRuns(ball);
    over.wickets += ball.wicket ? 1 : 0;
    over.ending = endingOf(ball);
  }
  return overs.reverse();
}

/** "Delta Drifters need 176 to win" after a first innings, the result after a second. */
function endingOf({ score, innings, battingTeam, bowlingTeam }: Ball): string | null {
  if (!inningsIsOver(score)) return null;
  if (innings === 1)
    return `${TEAM_NAMES[bowlingTeam] ?? bowlingTeam} need ${score.runs + 1} to win`;
  return resultOf(score, battingTeam, bowlingTeam);
}

/** "Plateau Panthers won by 3 wickets". */
const resultOf = (score: Score, batting: string, bowling: string) =>
  describeResult(score, TEAM_NAMES[batting] ?? batting, TEAM_NAMES[bowling] ?? bowling);

export const overIsDone = (ball: Ball) => ball.isLegal && ball.ballInOver === 6;

/** The balls of the over the newest ball belongs to, oldest first. */
export function currentOver(balls: Ball[]): Ball[] {
  const last = balls.at(-1);
  if (!last) return [];
  let start = balls.length - 1;
  while (start > 0 && sameOver(balls[start - 1]!, last)) start -= 1;
  return balls.slice(start);
}

/** What happened, in as few words as a scoreboard uses. */
export function outcome(ball: Ball): string {
  const { event, runsBat, extra } = ball;
  switch (event) {
    case 'dot':
      return 'no run';
    case 'single':
      return '1 run';
    case 'double':
      return '2 runs';
    case 'triple':
      return '3 runs';
    case 'four':
      return 'FOUR';
    case 'six':
      return 'SIX';
    case 'wicket':
      return 'OUT';
    case 'wide':
      return extra!.runs > 1 ? `WIDE, ${extra!.runs} runs` : 'WIDE';
    case 'noball':
      return runsBat > 0 ? `NO BALL, ${runsBat} off the bat` : 'NO BALL';
    case 'bye':
      return extra!.runs > 1 ? `${extra!.runs} BYES` : 'BYE';
    case 'legbye':
      return extra!.runs > 1 ? `${extra!.runs} LEG BYES` : 'LEG BYE';
  }
}

/** The text on a bead. Extras carry their runs, so "4nb" is a no-ball hit for four. */
export function beadText(ball: Ball): string {
  const { event, runsBat, extra } = ball;
  const times = (n: number, tag: string) => (n > 0 ? `${n}${tag}` : tag);
  switch (event) {
    case 'dot':
      return '•';
    case 'wicket':
      return 'W';
    case 'wide':
      return extra!.runs > 1 ? times(extra!.runs, 'wd') : 'wd';
    case 'noball':
      return times(runsBat, 'nb');
    case 'bye':
      return times(extra!.runs, 'b');
    case 'legbye':
      return times(extra!.runs, 'lb');
    default:
      return String(runsBat);
  }
}

/** "Aarav Kale" to "Kale". There is only room for one name on most screens. */
export const surname = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);

/** "Ranade to Menon". Surnames only, so the line fits a phone. */
export function whoToWhom({ bowler, batter }: Ball): string {
  return `${surname(bowler)} to ${surname(batter)}`;
}

/** "Ravi Menon c Joshi b Ranade", the way a scorer writes it. */
export function dismissal(ball: Ball): string | null {
  return ball.wicket && `${ball.wicket.playerOut} ${howOut(ball.wicket, ball.bowler)}`;
}

/** Who faces the next ball. After a wicket the new batter is unknown until they face one. */
export function onStrike(ball: Ball): string | null {
  const swap = battersCrossed(ball) !== overIsDone(ball);
  const next = swap ? ball.nonStriker : ball.batter;
  return next === ball.wicket?.playerOut ? null : next;
}

/** One sentence for a screen reader. */
export function spoken(ball: Ball): string {
  const { score, wicket, batter } = ball;
  const what = wicket ? `Out. ${dismissal(ball)}.` : `${outcome(ball)}, ${batter}.`;
  return `${what} ${ball.battingTeam} ${score.runs} for ${score.wickets} after ${score.overs} overs.`;
}

/** What the side batting second still has to do. Null in the first innings. */
export function chase({ target, runs, ballsLeft }: Score) {
  return target === null ? null : { runs: Math.max(0, target - runs), balls: ballsLeft };
}

/** The one thing the score means right now, in a sentence. */
export function situation({ score, batting, bowling, innings }: Scoreline): string {
  if (inningsIsOver(score)) {
    return innings === 1
      ? `${TEAM_NAMES[bowling] ?? bowling} need ${score.runs + 1} to win`
      : resultOf(score, batting, bowling);
  }
  const need = chase(score);
  if (need) return `Need ${plural(need.runs, 'run')} from ${plural(need.balls, 'ball')}`;
  return 'Batting first';
}
