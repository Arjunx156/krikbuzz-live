import { describe, expect, it } from 'vitest';
import { bucketOf, buildScore, endsOver, openOver, pointsFor, type Bucket } from '../src';

describe('buckets', () => {
  it.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ])('%i runs is %s', (runs, bucket) => {
    expect(bucketOf(runs)).toBe(bucket);
  });

  it.each([
    ['0-5', '0-5', 10],
    ['0-5', '6-10', 3],
    ['0-5', '11+', 0],
    ['6-10', '0-5', 3],
    ['6-10', '6-10', 10],
    ['6-10', '11+', 3],
    ['11+', '0-5', 0],
    ['11+', '6-10', 3],
    ['11+', '11+', 10],
  ] satisfies [Bucket, Bucket, number][])('calling %s when it is %s earns %i', (pick, was, pts) => {
    expect(pointsFor(pick, was)).toBe(pts);
  });
});

describe('which over is open', () => {
  /** The match just after a ball of the given over, with that many wickets down. */
  const after = (innings: 1 | 2, over: number, wickets = 2, runs = 50) => ({
    instance: 7,
    innings,
    over,
    score: buildScore(runs, wickets, over * 6 + 1, innings === 2 ? 100 : null),
  });

  it.each([
    ['the first ball of an over opens the next one', after(1, 0), [7, 1, 1]],
    ['the same in the second innings', after(2, 4), [7, 2, 5]],
    ['the last over opens the chase', after(1, 19), [7, 2, 0]],
    ['all out opens the chase early', after(1, 11, 10), [7, 2, 0]],
    ['the last over of a match opens the next match', after(2, 19), [8, 1, 0]],
    ['reaching the target opens the next match', after(2, 12, 3, 101), [8, 1, 0]],
  ])('%s', (_name, last, [instance, innings, over]) => {
    expect(openOver(last)).toEqual({ instance, innings, over });
  });
});

describe('when an over is finished', () => {
  const ball = (ballInOver: number, isLegal: boolean, runs = 50) => ({
    ballInOver,
    isLegal,
    score: buildScore(runs, 2, 30 + ballInOver, 100),
  });

  it('needs six legal balls', () => {
    expect(endsOver(ball(5, true))).toBe(false);
    expect(endsOver(ball(6, true))).toBe(true);
  });

  it('is not finished by a wide after the fifth ball', () => {
    expect(endsOver(ball(5, false))).toBe(false);
  });

  it('is cut short when the target is reached', () => {
    expect(endsOver(ball(2, true, 100))).toBe(true);
  });
});
