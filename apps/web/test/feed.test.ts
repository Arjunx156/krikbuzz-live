import { buildScore, type Ball, type Delivery } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import {
  beadText,
  buildFeed,
  closing,
  currentOver,
  onStrike,
  outcome,
  plural,
  spoken,
} from '../lib/feed';
import { bowled, dot, innings, runs, wide } from './balls';

const one = (delivery: Partial<Delivery>): Ball => innings([{ ...dot, ...delivery }])[0]!;

describe('buildFeed', () => {
  it('is newest first and closes each over with its total', () => {
    const balls = innings([
      ...Array<Delivery>(6).fill(dot),
      runs(4),
      wide,
      runs(1),
      bowled(),
      dot,
      dot,
      dot,
    ]);
    const rows = buildFeed(balls);
    expect(rows[0]).toMatchObject({ kind: 'over', over: 2, runs: 6, wickets: 1 });
    expect(rows[1]).toMatchObject({ kind: 'ball', ball: { seq: 13 } });
  });

  it('leaves out the total of an over it only saw part of', () => {
    const balls = innings(Array<Delivery>(12).fill(runs(1))).slice(3);
    const overs = buildFeed(balls).filter((row) => row.kind === 'over');
    expect(overs.map((row) => row.over)).toEqual([2]);
  });

  it('marks the end of an innings and of a match', () => {
    const allOut = Array<Delivery>(10).fill(bowled());
    const first = innings([runs(4), ...allOut]);
    const chase = innings([runs(6)], { firstSeq: 12, number: 2, target: 5 });
    const rows = buildFeed([...first, ...chase]);
    expect(rows[0]).toMatchObject({ kind: 'result', text: 'PAN won by 10 wickets' });
    expect(rows.find((row) => row.kind === 'innings')).toMatchObject({ target: 5 });
  });

  it('says so when a match is stopped before the end', () => {
    const stopped = innings([dot, runs(4)]);
    const next = innings([dot], { firstSeq: 3, instance: 2 });
    const rows = buildFeed([...stopped, ...next]);
    expect(rows[1]).toMatchObject({
      kind: 'result',
      text: 'Match stopped early',
      ball: { seq: 2 },
    });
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

it('never says "1 runs"', () => {
  expect([0, 1, 2].map((n) => plural(n, 'run'))).toEqual(['0 runs', '1 run', '2 runs']);
});

describe('closing', () => {
  const after = (runs: number, wickets: number, legalBalls: number, target: number | null) =>
    closing({
      score: buildScore(runs, wickets, legalBalls, target),
      batting: 'PAN',
      bowling: 'HAW',
    });

  it('says nothing while the innings is on', () => {
    expect(after(150, 9, 119, null)).toBeNull();
    expect(after(150, 9, 119, 152)).toBeNull();
  });

  it.each([
    ['all out in the first innings', after(150, 10, 90, null), 'HAW need', '151', 'to win.'],
    ['out of balls', after(147, 6, 120, 151), 'Match over', 'HAW WIN', 'HAW won by 3 runs.'],
    ['target reached', after(153, 4, 100, 151), 'Match over', 'PAN WIN', 'PAN won by 6 wickets.'],
    ['scores level', after(150, 6, 120, 151), 'Match over', 'TIED', 'Match tied.'],
  ])('%s', (_name, got, title, big, note) => {
    expect(got).toMatchObject({ title, big, note });
  });
});
