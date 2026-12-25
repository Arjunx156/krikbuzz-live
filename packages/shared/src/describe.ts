import { WICKETS_PER_INNINGS } from './cricket';
import type { EngineBall, Score, Wicket } from './types';

/** Every team is invented. */
export const TEAM_NAMES: Record<string, string> = {
  HAW: 'Harbour Hawks',
  PAN: 'Plateau Panthers',
  DEL: 'Delta Drifters',
  SUM: 'Summit Strikers',
};

/** "1 run", "2 runs", "3 sixes". */
export const plural = (n: number, noun: string) =>
  `${n} ${noun}${n === 1 ? '' : noun.endsWith('x') ? 'es' : 's'}`;

/** The result of a finished chase, from the score of the side batting second. */
export function describeResult(score: Score, batting: string, bowling: string): string {
  const toDefend = score.target! - 1;
  if (score.runs > toDefend) {
    return `${batting} won by ${plural(WICKETS_PER_INNINGS - score.wickets, 'wicket')}`;
  }
  if (score.runs === toDefend) return 'Match tied';
  return `${bowling} won by ${plural(toDefend - score.runs, 'run')}`;
}

/** The scorer's shorthand: "c Joshi b Ranade". */
export function howOut({ kind, fielder }: Wicket, bowler: string): string {
  switch (kind) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'caught':
      return fielder === bowler ? `c & b ${bowler}` : `c ${fielder} b ${bowler}`;
    case 'stumped':
      return `st ${fielder} b ${bowler}`;
    case 'runout':
      return `run out (${fielder})`;
  }
}

/** The same in words anybody can read: "caught by Joshi, bowled by Ranade". */
export function howOutInWords({ kind, fielder }: Wicket, bowler: string): string {
  switch (kind) {
    case 'bowled':
      return `bowled by ${bowler}`;
    case 'lbw':
      return `lbw to ${bowler}`;
    case 'caught':
      return fielder === bowler
        ? `caught and bowled by ${bowler}`
        : `caught by ${fielder}, bowled by ${bowler}`;
    case 'stumped':
      return `stumped by ${fielder}, bowled by ${bowler}`;
    case 'runout':
      return `run out by ${fielder}`;
  }
}

/**
 * The name of a ball: "9.6" is the last one of the tenth over. `display` is the overs bowled so
 * far, so there the same ball is "10.0". A wide has the number of the ball that has to follow it.
 */
export const ballName = ({ over, ballInOver, isLegal }: EngineBall): string =>
  `${over}.${isLegal ? ballInOver : ballInOver + 1}`;

/** A ball in one or two letters. Extras carry their runs, so "4nb" is a no-ball hit for four. */
export function beadText({ event, runsBat, extra }: EngineBall): string {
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
