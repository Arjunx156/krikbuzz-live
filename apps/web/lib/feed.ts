import {
  battersCrossed,
  describeResult,
  howOut,
  inningsIsOver,
  totalRuns,
  type Ball,
  type Score,
} from '@krikbuzz/shared';
import type { Scoreline } from './store';

/** "1 run", "2 runs". */
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export type FeedRow =
  | { kind: 'ball'; key: string; ball: Ball }
  | { kind: 'over'; key: string; over: number; runs: number; wickets: number; ball: Ball }
  | { kind: 'innings'; key: string; ball: Ball; target: number }
  | { kind: 'result'; key: string; ball: Ball; text: string };

const sameOver = (a: Ball, b: Ball) =>
  a.over === b.over && a.innings === b.innings && a.instance === b.instance;

export const overIsDone = (ball: Ball) => ball.isLegal && ball.ballInOver === 6;

/** The balls of the over the newest ball belongs to, oldest first. */
export function currentOver(balls: Ball[]): Ball[] {
  const last = balls.at(-1);
  if (!last) return [];
  let start = balls.length - 1;
  while (start > 0 && sameOver(balls[start - 1]!, last)) start -= 1;
  return balls.slice(start);
}

/** Balls plus what a scorer would write between them, newest first. */
export function buildFeed(balls: Ball[]): FeedRow[] {
  const rows: FeedRow[] = [];
  let runs = 0;
  let wickets = 0;
  let overStart = 0;
  balls.forEach((ball, i) => {
    const previous = balls[i - 1];
    if (previous && !sameOver(previous, ball)) {
      overStart = i;
      runs = wickets = 0;
    }
    // an admin can start a new match before the old one has finished
    if (previous && previous.instance !== ball.instance && !inningsIsOver(previous.score)) {
      const text = 'Match stopped early';
      rows.push({ kind: 'result', key: `${previous.seq}-stopped`, ball: previous, text });
    }
    runs += totalRuns(ball);
    wickets += ball.wicket ? 1 : 0;
    rows.push({ kind: 'ball', key: `${ball.seq}`, ball });

    // the oldest over we hold may be missing its first balls, so its total cannot be trusted
    if (overIsDone(ball) && overStart > 0) {
      rows.push({
        kind: 'over',
        key: `${ball.seq}-over`,
        over: ball.over + 1,
        runs,
        wickets,
        ball,
      });
    }
    if (!inningsIsOver(ball.score)) return;
    if (ball.innings === 1) {
      rows.push({ kind: 'innings', key: `${ball.seq}-end`, ball, target: ball.score.runs + 1 });
    } else {
      const text = describeResult(ball.score, ball.battingTeam, ball.bowlingTeam);
      rows.push({ kind: 'result', key: `${ball.seq}-end`, ball, text });
    }
  });
  return rows.reverse();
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

/** "Ranade to Menon". Surnames only, so the line fits a phone. */
export function whoToWhom({ bowler, batter }: Ball): string {
  const surname = (name: string) => name.slice(name.lastIndexOf(' ') + 1);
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

/** What the panel says between the last ball of an innings and the next one. Null while it is on. */
export function closing({
  score,
  batting,
  bowling,
}: Pick<Scoreline, 'score' | 'batting' | 'bowling'>) {
  if (!inningsIsOver(score)) return null;
  if (score.target === null) {
    const target = `${score.runs + 1}`;
    return {
      title: `${bowling} need`,
      big: target,
      note: 'to win.',
      short: `${bowling} need ${target}`,
    };
  }
  const note = `${describeResult(score, batting, bowling)}.`;
  const level = score.runs === score.target - 1;
  const winner = score.runs >= score.target ? batting : bowling;
  const big = level ? 'TIED' : `${winner} WIN`;
  return { title: 'Match over', big, note, short: big };
}
