import {
  describeResult,
  formatOvers,
  howOut,
  howOutInWords,
  inningsIsOver,
  plural,
  projectedScore,
  TEAM_NAMES,
  totalRuns,
  type Ball,
  type MatchSummary,
  type Score,
  type Scorecard,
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

/** One sentence for a screen reader. */
export function spoken(ball: Ball): string {
  const { score, wicket, batter } = ball;
  // read out loud, "c Joshi b Ranade" is only letters
  const what = wicket
    ? `Out. ${wicket.playerOut}, ${howOutInWords(wicket, ball.bowler)}.`
    : `${outcome(ball)}, ${batter}.`;
  return `${what} ${ball.battingTeam} ${score.runs} for ${score.wickets} after ${score.overs} overs.`;
}

/** What the side batting second still has to do. Null in the first innings. */
export function chase({ target, runs, ballsLeft }: Score) {
  return target === null ? null : { runs: Math.max(0, target - runs), balls: ballsLeft };
}

/** One of the two teams. `total` is null until it has come in to bat. */
export interface Side {
  team: string;
  total: { runs: number; wickets: number; overs: string } | null;
  batting: boolean;
}

/** Both teams in the order they bat, from the cards, or from a summary while there are none. */
export function sidesOf(cards: Scorecard[], summary: MatchSummary | null): Side[] {
  const now = cards.at(-1);
  if (now) {
    const sides = cards.map(({ battingTeam: team, runs, wickets, legalBalls }, i) => ({
      team,
      total: { runs, wickets, overs: formatOvers(legalBalls) },
      batting: i === cards.length - 1,
    }));
    return cards.length > 1 ? sides : [...sides, yetToBat(now.bowlingTeam)];
  }
  if (!summary) return [];
  const { battingTeam, teams, score, firstInnings } = summary;
  const other = teams.a === battingTeam ? teams.b : teams.a;
  const batting = { team: battingTeam, total: score, batting: true };
  return firstInnings
    ? [{ team: other, total: firstInnings, batting: false }, batting]
    : [batting, yetToBat(other)];
}

const yetToBat = (team: string): Side => ({ team, total: null, batting: false });

/** The one thing the score means right now, in a sentence. */
export function situation({ score, batting, bowling, innings }: Scoreline, card?: Scorecard) {
  if (inningsIsOver(score)) {
    return innings === 1
      ? `${TEAM_NAMES[bowling] ?? bowling} need ${score.runs + 1} to win`
      : resultOf(score, batting, bowling);
  }
  const need = chase(score);
  if (need) return `Need ${plural(need.runs, 'run')} from ${plural(need.balls, 'ball')}`;
  // with nothing to chase yet, it is about the two at the wicket
  const stand = card?.partnerships.at(-1);
  if (!stand?.open) return 'Batting first';
  const [one, other] = stand.batters.map(surname);
  return `${one} and ${other}: ${stand.runs} together`;
}

/** The same in the few words that fit next to the small score on a phone. */
export function briefly(score: Score): string {
  const need = inningsIsOver(score) ? null : chase(score);
  return need ? `Need ${need.runs} from ${need.balls}` : `${score.runRate.toFixed(2)} an over`;
}

/** One six would project a score of 720, so wait two overs before guessing. */
const ENOUGH_TO_PROJECT = 12;

/** The overs, how fast the runs are coming and what that leads to. A line can end between two. */
export function pace(score: Score): string[] {
  const { runs, legalBalls, overs, runRate, requiredRate } = score;
  if (legalBalls === 0) return ['0 overs'];
  const soFar = `${overs} overs`;
  const rate = `at ${runRate.toFixed(2)} an over`;
  if (inningsIsOver(score)) return [soFar, rate];
  if (requiredRate !== null) return [soFar, `${rate},`, `needing ${requiredRate.toFixed(2)}`];
  if (legalBalls < ENOUGH_TO_PROJECT) return [soFar, rate];
  return [soFar, `${rate},`, `on course for ${projectedScore(runs, legalBalls)}`];
}

/** What a ball was worth talking about, if it was: a wicket, a fifty, a hundred or a six. */
export function moment(ball: Ball, card: Scorecard): string | null {
  const { wicket, runsBat } = ball;
  const of = (name: string) => card.batting.find((line) => line.name === name);
  if (wicket) return `${surname(wicket.playerOut)} is out for ${of(wicket.playerOut)?.runs ?? 0}`;
  const { runs = 0, balls = 0 } = of(ball.batter) ?? {};
  const name = surname(ball.batter);
  for (const [mark, word] of [
    [100, 'A hundred'],
    [50, 'Fifty'],
  ] as const) {
    if (runs >= mark && runs - runsBat < mark) return `${word} for ${name}, from ${balls} balls`;
  }
  return runsBat === 6 ? `Six from ${name}, ${runs} off ${balls}` : null;
}
