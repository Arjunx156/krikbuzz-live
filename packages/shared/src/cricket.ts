import type { BallEvent, Delivery, EngineBall, Score } from './types';

export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 20;
export const BALLS_PER_INNINGS = BALLS_PER_OVER * OVERS_PER_INNINGS;
export const WICKETS_PER_INNINGS = 10;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** 93 legal balls is "15.3"; the sixth ball of an over rolls to "16.0", never "15.6". */
export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

export function runRate(runs: number, legalBalls: number): number {
  return legalBalls === 0 ? 0 : round2(runs / (legalBalls / BALLS_PER_OVER));
}

/** Null when there is no chase or no balls left to chase with. The UI shows "-". */
export function requiredRate(
  target: number | null,
  runs: number,
  ballsLeft: number,
): number | null {
  if (target === null || ballsLeft === 0) return null;
  return round2(Math.max(0, target - runs) / (ballsLeft / BALLS_PER_OVER));
}

/** Innings total if the current run rate holds. Uses the unrounded rate. */
export function projectedScore(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return Math.round((runs / legalBalls) * BALLS_PER_INNINGS);
}

export function buildScore(
  runs: number,
  wickets: number,
  legalBalls: number,
  target: number | null,
): Score {
  const ballsLeft = BALLS_PER_INNINGS - legalBalls;
  return {
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    legalBalls,
    runRate: runRate(runs, legalBalls),
    target,
    requiredRate: requiredRate(target, runs, ballsLeft),
    ballsLeft,
  };
}

/** Wides and no-balls must be bowled again; byes and leg-byes count. */
export function isLegal(d: Delivery): boolean {
  return d.extra?.type !== 'wide' && d.extra?.type !== 'noball';
}

export function totalRuns(d: Delivery): number {
  return d.runsBat + (d.extra?.runs ?? 0);
}

/** Byes and leg-byes are the only runs not charged to the bowler. */
export function runsOffBowler(d: Delivery): number {
  const isBye = d.extra?.type === 'bye' || d.extra?.type === 'legbye';
  return d.runsBat + (isBye ? 0 : (d.extra?.runs ?? 0));
}

/** A run out is credited to the fielders, not the bowler. */
export function isBowlersWicket(d: Delivery): boolean {
  return d.wicket !== null && d.wicket.kind !== 'runout';
}

/**
 * Did the batters end up at opposite ends because of runs taken on this ball?
 * The one-run penalty for a wide or no-ball is awarded, not run, so it is left out.
 * The swap at the end of an over is separate; the engine applies both.
 */
export function battersCrossed(d: Delivery): boolean {
  const penalty = isLegal(d) ? 0 : 1;
  return (totalRuns(d) - penalty) % 2 === 1;
}

/** Who faces the next ball. After a wicket the new batter is unknown until they face one. */
export function onStrike(ball: EngineBall): string | null {
  const overIsDone = ball.isLegal && ball.ballInOver === BALLS_PER_OVER;
  const next = battersCrossed(ball) === overIsDone ? ball.batter : ball.nonStriker;
  return next === ball.wicket?.playerOut ? null : next;
}

export function eventOf(d: Delivery): BallEvent {
  if (d.wicket) return 'wicket';
  if (d.extra) return d.extra.type;
  switch (d.runsBat) {
    case 0:
      return 'dot';
    case 1:
      return 'single';
    case 2:
      return 'double';
    case 3:
      return 'triple';
    case 4:
      return 'four';
    case 6:
      return 'six';
    default:
      throw new Error(`no event for ${d.runsBat} runs off the bat`);
  }
}

export function inningsIsOver(score: Score): boolean {
  const chased = score.target !== null && score.runs >= score.target;
  return score.wickets === WICKETS_PER_INNINGS || score.ballsLeft === 0 || chased;
}
