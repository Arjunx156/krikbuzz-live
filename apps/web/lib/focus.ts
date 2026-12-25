import { formatOvers, plural, type Ball, type Scorecard } from '@krikbuzz/shared';
import { surname } from './feed';

/** What a fan has picked out of the innings. The ground, the chart and the feed fade the rest. */
export type Focus = { over: number } | { batter: string } | { bowler: string };

export function inFocus(ball: Ball, focus: Focus | null): boolean {
  if (focus === null) return true;
  if ('over' in focus) return ball.over === focus.over;
  if ('batter' in focus) return ball.batter === focus.batter;
  return ball.bowler === focus.bowler;
}

export const sameFocus = (a: Focus | null, b: Focus | null): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** "Over 12: 9 runs, 1 out" or "Menon: 48 from 31 balls". */
export function describeFocus(focus: Focus, card: Scorecard): string {
  if ('over' in focus) {
    const { runs = 0, wickets = 0 } = card.overs.find(({ over }) => over === focus.over) ?? {};
    return `Over ${focus.over + 1}: ${plural(runs, 'run')}${wickets > 0 ? `, ${wickets} out` : ''}`;
  }
  if ('batter' in focus) {
    const line = card.batting.find(({ name }) => name === focus.batter);
    return `${surname(focus.batter)}: ${line?.runs ?? 0} from ${plural(line?.balls ?? 0, 'ball')}`;
  }
  const line = card.bowling.find(({ name }) => name === focus.bowler);
  return `${surname(focus.bowler)}: ${line?.wickets ?? 0}/${line?.runs ?? 0} in ${formatOvers(line?.legalBalls ?? 0)}`;
}
