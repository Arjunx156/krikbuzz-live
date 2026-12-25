import type { Ball, Delivery, MatchSummary, Scorecard } from '@krikbuzz/shared';
import { addToCards, beadText, buildScore, onStrike } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import {
  briefly,
  currentOver,
  groupOvers,
  moment,
  outcome,
  pace,
  sidesOf,
  situation,
  spoken,
} from '../lib/feed';
import { bowled, dot, innings, runs, wide } from './balls';

const one = (delivery: Partial<Delivery>): Ball => innings([{ ...dot, ...delivery }])[0]!;
const cardsOf = (balls: Ball[]) => balls.reduce<Scorecard[]>(addToCards, []);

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
    'Out. Asha, bowled by Chand. HAW 4 for 1 after 0.2 overs.',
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

  it('is about the two at the wicket while there is nothing to chase', () => {
    const line = (deliveries: Delivery[]) => {
      const balls = innings(deliveries);
      const { score, innings: number, battingTeam: batting, bowlingTeam: bowling } = balls.at(-1)!;
      return situation({ score, batting, bowling, innings: number }, cardsOf(balls)[0]);
    };
    expect(line([runs(4), wide, dot])).toBe('Asha and Bela: 5 together');
    expect(line([runs(4), bowled()])).toBe('Batting first'); // the next pair is not in yet
  });
});

it.each([
  ['a first innings', buildScore(50, 1, 40, null), '7.50 an over'],
  ['a chase', buildScore(50, 1, 40, 152), 'Need 102 from 80'],
  ['a chase that is over', buildScore(152, 1, 100, 152), '9.12 an over'],
])('fits %s next to the small score', (_, score, words) => {
  expect(briefly(score)).toBe(words);
});

it.each([
  ['before the first ball', buildScore(0, 0, 0, null), '0 overs'],
  ['too early to guess', buildScore(12, 0, 11, null), '1.5 overs at 6.55 an over'],
  ['after two overs', buildScore(18, 0, 12, null), '2.0 overs at 9.00 an over, on course for 180'],
  ['once a first innings is over', buildScore(180, 4, 120, null), '20.0 overs at 9.00 an over'],
  ['in a chase', buildScore(60, 2, 60, 151), '10.0 overs at 6.00 an over, needing 9.10'],
  ['once it is won', buildScore(151, 2, 90, 151), '15.0 overs at 10.07 an over'],
])('tells how fast the runs come %s', (_, score, words) => {
  expect(pace(score).join(' ')).toBe(words);
});

describe('moments worth talking about', () => {
  const after = (deliveries: Delivery[]) => {
    const balls = innings(deliveries);
    return moment(balls.at(-1)!, cardsOf(balls)[0]!);
  };
  const sixes = (n: number) => Array<Delivery>(n).fill(runs(6));

  it.each([
    ['a dot', [dot], null],
    ['a four', [runs(4)], null],
    ['a six', [runs(1), runs(6)], 'Six from Asha, 7 off 2'],
    ['the six that makes it fifty', sixes(9), 'Fifty for Asha, from 9 balls'],
    ['the six after it', sixes(10), 'Six from Asha, 60 off 10'],
    ['the six that makes it a hundred', sixes(17), 'A hundred for Asha, from 17 balls'],
    ['a wicket', [runs(4), bowled()], 'Asha is out for 4'],
  ])('%s', (_, deliveries, words) => {
    expect(after(deliveries)).toBe(words);
  });
});

describe('the two sides', () => {
  const first = innings([runs(4), dot]);
  const chasing = innings([runs(1)], { firstSeq: 3, number: 2, target: 5 });
  const total = (runs: number, wickets: number, overs: string) => ({ runs, wickets, overs });

  it('come from the cards, in the order they bat', () => {
    expect(sidesOf(cardsOf(first), null)).toEqual([
      { team: 'HAW', total: total(4, 0, '0.2'), batting: true },
      { team: 'PAN', total: null, batting: false },
    ]);
    expect(sidesOf(cardsOf([...first, ...chasing]), null)).toEqual([
      { team: 'HAW', total: total(4, 0, '0.2'), batting: false },
      { team: 'PAN', total: total(1, 0, '0.1'), batting: true },
    ]);
  });

  it('come from the summary until there is a ball', () => {
    const summary = {
      battingTeam: 'PAN',
      teams: { a: 'HAW', b: 'PAN' },
      score: buildScore(30, 1, 24, 151),
      firstInnings: buildScore(150, 6, 120, null),
    } as MatchSummary;
    expect(sidesOf([], summary)).toMatchObject([
      { team: 'HAW', total: { runs: 150, wickets: 6 }, batting: false },
      { team: 'PAN', total: { runs: 30, wickets: 1 }, batting: true },
    ]);
    expect(sidesOf([], { ...summary, firstInnings: null })).toMatchObject([
      { team: 'PAN', total: { runs: 30 }, batting: true },
      { team: 'HAW', total: null, batting: false },
    ]);
    expect(sidesOf([], null)).toEqual([]);
  });
});
