import { WICKETS_PER_INNINGS } from './cricket';
import type { Score, Wicket } from './types';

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
