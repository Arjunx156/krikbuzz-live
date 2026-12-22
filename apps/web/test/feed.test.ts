import type { Ball, Delivery } from '@krikbuzz/shared';
import { buildScore } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import {
  beadText,
  currentOver,
  groupOvers,
  onStrike,
  outcome,
  situation,
  spoken,
} from '../lib/feed';
import { bowled, dot, innings, runs, wide } from './balls';

const one = (delivery: Partial<Delivery>): Ball => innings([{ ...dot, ...delivery }])[0]!;

describe('groupOvers', () => {
  it('puts the newest over first, each with its own total', () => {
    const over = Array<Delivery>(6).fill(dot);
    const overs = groupOvers(innings([...over, runs(4), wide, runs(1), bowled(), dot]));
    expect(overs).toHaveLength(2);
    expect(overs[0]).toMatchObject({ runs: 6, wickets: 1, ending: null, last: { over: 1 } });
    expect(overs[0]!.balls.map((ball) => ball.seq)).toEqual([7, 8, 9, 10, 11]);
    expect(overs[1]).toMatchObject({ runs: 0, wickets: 0 });
  });

  it('marks the end of an innings and of a match', () => {
    const allOut = Array<Delivery>(10).fill(bowled());
    const first = innings([runs(4), ...allOut]);
    const chase = innings([runs(6)], { firstSeq: 12, number: 2, target: 5 });
    const endings = groupOvers([...first, ...chase]).map((over) => over.ending);
    expect(endings).toEqual([
      'Plateau Panthers won by 10 wickets',
      'Plateau Panthers need 5 to win',
      null,
    ]);
  });

  it('says so when a match is stopped before the end', () => {
    const stopped = innings([dot, runs(4)]);
    const next = innings([dot], { firstSeq: 3, instance: 2 });
    expect(groupOvers([...stopped, ...next])[1]!.ending).toBe('Match stopped early');
  });
});

it('finds the current over, extras included', () => {
  const balls = innings([...Array<Delivery>(6).fill(dot), wide, dot, wide]);
  expect(currentOver(balls).map((b) => b.seq)).toEqual([7, 8, 9]);
  expect(currentOver([])).toEqual([]);
});

describe('onStrike', () => {
  it.each([
    ['a dot leaves the batter on strike', [dot], 'Asha'],
    ['a single swaps them', [runs(1)], 'Bela'],
    ['the end of the over swaps them', Array<Delivery>(6).fill(dot), 'Bela'],
    ['a single off the last ball cancels out', [dot, dot, dot, dot, dot, runs(1)], 'Asha'],
    ['a plain wide does not swap them', [wide], 'Asha'],
    ['after a wicket the new batter is not known yet', [bowled()], null],
  ])('%s', (_name, deliveries, expected) => {
    expect(onStrike(innings(deliveries).at(-1)!)).toBe(expected);
  });
});

it.each([
  [{}, '•', 'no run'],
  [{ runsBat: 2 }, '2', '2 runs'],
  [{ runsBat: 6 }, '6', 'SIX'],
  [{ extra: { type: 'wide', runs: 1 } }, 'wd', 'WIDE'],
  [{ extra: { type: 'wide', runs: 5 } }, '5wd', 'WIDE, 5 runs'],
  [{ extra: { type: 'noball', runs: 1 } }, 'nb', 'NO BALL'],
  [{ runsBat: 4, extra: { type: 'noball', runs: 1 } }, '4nb', 'NO BALL, 4 off the bat'],
  [{ extra: { type: 'legbye', runs: 1 } }, '1lb', 'LEG BYE'],
  [{ extra: { type: 'bye', runs: 4 } }, '4b', '4 BYES'],
] satisfies [Partial<Delivery>, string, string][])('names %j', (delivery, bead, words) => {
  expect(beadText(one(delivery))).toBe(bead);
  expect(outcome(one(delivery))).toBe(words);
});

it('reads a wicket out as one sentence', () => {
  expect(spoken(innings([runs(4), bowled()]).at(-1)!)).toBe(
    'Out. Asha b Chand. HAW 4 for 1 after 0.2 overs.',
  );
});

describe('situation', () => {
  const after = (runs: number, wickets: number, legalBalls: number, target: number | null) =>
    situation({
      score: buildScore(runs, wickets, legalBalls, target),
      batting: 'PAN',
      bowling: 'HAW',
      innings: target === null ? 1 : 2,
    });

  it.each([
    ['the first innings is on', after(50, 1, 40, null), 'Batting first'],
    ['the first innings is over', after(150, 10, 90, null), 'Harbour Hawks need 151 to win'],
    ['a chase is on', after(150, 9, 119, 152), 'Need 2 runs from 1 ball'],
    ['it runs out of balls', after(147, 6, 120, 151), 'Harbour Hawks won by 3 runs'],
    ['it reaches the target', after(153, 4, 100, 151), 'Plateau Panthers won by 6 wickets'],
    ['the scores finish level', after(150, 6, 120, 151), 'Match tied'],
  ])('when %s', (_name, got, expected) => {
    expect(got).toBe(expected);
  });
});
