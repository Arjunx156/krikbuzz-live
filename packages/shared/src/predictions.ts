import { inningsIsOver, OVERS_PER_INNINGS } from './cricket';
import type { Ball, EngineBall } from './types';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

/** Over runs are everything conceded in the over, extras included. */
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** 10 for the right bucket, 3 for the one next to it, otherwise nothing. */
export function pointsFor(pick: Bucket, actual: Bucket): 10 | 3 | 0 {
  const apart = Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(actual));
  return apart === 0 ? 10 : apart === 1 ? 3 : 0;
}

/** One over of one match. `over` counts from 0, the same as on a ball. */
export interface OverId {
  instance: number;
  innings: 1 | 2;
  over: number;
}

/**
 * The over fans can predict right now, worked out from the last ball bowled. It is always the next
 * over to start, so it opens when the over before it starts and locks on its own first ball.
 */
export function openOver(last: Pick<Ball, 'instance' | 'innings' | 'over' | 'score'>): OverId {
  const { instance, innings, over, score } = last;
  if (over + 1 < OVERS_PER_INNINGS && !inningsIsOver(score)) {
    return { instance, innings, over: over + 1 };
  }
  // the innings has ended, or is in its last over, so next up is the start of another one
  return innings === 1
    ? { instance, innings: 2, over: 0 }
    : { instance: instance + 1, innings: 1, over: 0 };
}

/** True once no more balls can be bowled in this ball's over. */
export const endsOver = (ball: Pick<EngineBall, 'isLegal' | 'ballInOver' | 'score'>): boolean =>
  (ball.isLegal && ball.ballInOver === 6) || inningsIsOver(ball.score);
