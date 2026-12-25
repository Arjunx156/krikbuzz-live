import { OVERS_PER_INNINGS, totalRuns, type Ball, type OverLine } from '@krikbuzz/shared';

/** One over of the innings chart. */
export interface Column {
  /** The balls that brought runs, oldest first. `wickets` counts the wickets, so none are in here. */
  scoring: Ball[];
  runs: number;
  wickets: number;
  /** What the other side made in the same over, or null if it never got that far. */
  rival: number | null;
}

/** The innings being played as twenty overs, with the first innings to measure a chase against. */
export function columnsOf(balls: Ball[], rivals: OverLine[]): Column[] {
  const last = balls.at(-1);
  const columns: Column[] = Array.from({ length: OVERS_PER_INNINGS }, (_, over) => ({
    scoring: [],
    runs: 0,
    wickets: 0,
    rival: rivals.find((line) => line.over === over)?.runs ?? null,
  }));
  for (const ball of balls) {
    if (ball.innings !== last?.innings || ball.instance !== last.instance) continue;
    const column = columns[ball.over]!;
    column.runs += totalRuns(ball);
    if (totalRuns(ball) > 0) column.scoring.push({ ...ball, wicket: null });
    if (ball.wicket) column.wickets += 1;
  }
  return columns;
}
