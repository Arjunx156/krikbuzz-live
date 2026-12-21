import { describe, expect, it } from 'vitest';
import {
  battersCrossed,
  buildScore,
  eventOf,
  formatOvers,
  inningsIsOver,
  isLegal,
  projectedScore,
  requiredRate,
  runRate,
  runsOffBowler,
  type Delivery,
} from '../src/index';

const ball = (d: Partial<Delivery>): Delivery => ({
  runsBat: 0,
  extra: null,
  wicket: null,
  shot: null,
  ...d,
});

describe('formatOvers', () => {
  it.each([
    [0, '0.0'],
    [5, '0.5'],
    [6, '1.0'],
    [7, '1.1'],
    [93, '15.3'],
    [119, '19.5'],
    [120, '20.0'],
  ])('%i legal balls is %s', (balls, text) => expect(formatOvers(balls)).toBe(text));

  it('never shows a sixth ball', () => {
    for (let balls = 0; balls <= 120; balls++) expect(formatOvers(balls)).not.toMatch(/\.[6-9]$/);
  });
});

describe('rates', () => {
  it('rounds run rate to two decimals', () => {
    expect(runRate(141, 93)).toBe(9.1);
    expect(runRate(10, 7)).toBe(8.57);
  });
  it('is zero before a legal ball is bowled', () => expect(runRate(5, 0)).toBe(0));

  it('computes the required rate', () => {
    expect(requiredRate(176, 141, 27)).toBe(7.78);
    expect(requiredRate(176, 0, 120)).toBe(8.8);
  });
  it('has no required rate without a target or balls', () => {
    expect(requiredRate(null, 50, 60)).toBeNull();
    expect(requiredRate(176, 170, 0)).toBeNull();
  });
  it('does not go negative once the target is passed', () =>
    expect(requiredRate(100, 104, 12)).toBe(0));

  it('projects at the current rate', () => {
    expect(projectedScore(80, 60)).toBe(160);
    expect(projectedScore(0, 0)).toBe(0);
    expect(projectedScore(171, 120)).toBe(171);
  });
});

describe('deliveries', () => {
  it('does not count wides and no-balls as legal', () => {
    expect(isLegal(ball({ extra: { type: 'wide', runs: 1 } }))).toBe(false);
    expect(isLegal(ball({ extra: { type: 'noball', runs: 1 } }))).toBe(false);
  });
  it('counts byes and leg-byes as legal', () => {
    expect(isLegal(ball({ extra: { type: 'bye', runs: 1 } }))).toBe(true);
    expect(isLegal(ball({ extra: { type: 'legbye', runs: 2 } }))).toBe(true);
  });
  it('charges wides and no-balls to the bowler, byes to nobody', () => {
    expect(runsOffBowler(ball({ extra: { type: 'wide', runs: 5 } }))).toBe(5);
    expect(runsOffBowler(ball({ runsBat: 4, extra: { type: 'noball', runs: 1 } }))).toBe(5);
    expect(runsOffBowler(ball({ extra: { type: 'legbye', runs: 4 } }))).toBe(0);
  });

  it.each([
    ['dot', {}, false],
    ['single', { runsBat: 1 }, true],
    ['two', { runsBat: 2 }, false],
    ['three', { runsBat: 3 }, true],
    ['four', { runsBat: 4 }, false],
    ['plain wide', { extra: { type: 'wide', runs: 1 } }, false],
    ['wide plus a run', { extra: { type: 'wide', runs: 2 } }, true],
    ['wide to the rope', { extra: { type: 'wide', runs: 5 } }, false],
    ['no-ball, no run', { extra: { type: 'noball', runs: 1 } }, false],
    ['no-ball and a single', { runsBat: 1, extra: { type: 'noball', runs: 1 } }, true],
    ['one bye', { extra: { type: 'bye', runs: 1 } }, true],
    ['two leg-byes', { extra: { type: 'legbye', runs: 2 } }, false],
  ] as [string, Partial<Delivery>, boolean][])('%s: crossed is %s', (_, d, crossed) =>
    expect(battersCrossed(ball(d))).toBe(crossed),
  );

  it('names the event, with a wicket taking priority', () => {
    expect(eventOf(ball({ runsBat: 4 }))).toBe('four');
    expect(eventOf(ball({ runsBat: 6, extra: { type: 'noball', runs: 1 } }))).toBe('noball');
    const wicket = { kind: 'runout', playerOut: 'A', fielder: 'B' } as const;
    expect(eventOf(ball({ runsBat: 1, wicket }))).toBe('wicket');
  });
});

describe('inningsIsOver', () => {
  it.each([
    ['10 wickets', buildScore(90, 10, 70, null), true],
    ['120 balls', buildScore(160, 5, 120, null), true],
    ['target reached mid-over', buildScore(161, 5, 112, 161), true],
    ['one short of the target', buildScore(160, 5, 112, 161), false],
    ['9 down with a ball left', buildScore(90, 9, 119, null), false],
  ])('%s', (_, score, over) => expect(inningsIsOver(score)).toBe(over));
});
