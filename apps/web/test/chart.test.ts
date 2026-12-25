import { addToCards, type Delivery, type Scorecard } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { columnsOf } from '../lib/chart';
import { bowled, dot, innings, runs, wide } from './balls';

const quiet = Array<Delivery>(6).fill(dot);

describe('an innings as twenty overs', () => {
  it('adds up each over, extras included, and keeps the balls that scored', () => {
    const columns = columnsOf(innings([...quiet, runs(4), wide, bowled(), runs(1)]), []);
    expect(columns).toHaveLength(20);
    expect(columns[0]).toMatchObject({ runs: 0, wickets: 0, scoring: [] });
    expect(columns[1]).toMatchObject({ runs: 6, wickets: 1 });
    expect(columns[1]!.scoring.map((ball) => ball.seq)).toEqual([7, 8, 10]);
    expect(columns[2]!.runs).toBe(0);
  });

  it('shows the run and the wicket of a run-out once each', () => {
    const runOut: Delivery = {
      ...runs(1),
      wicket: { kind: 'runout', playerOut: 'Asha', fielder: 'Bala' },
    };
    const [column] = columnsOf(innings([runOut]), []);
    expect(column).toMatchObject({ runs: 1, wickets: 1 });
    expect(column!.scoring.map(({ runsBat, wicket }) => ({ runsBat, wicket }))).toEqual([
      { runsBat: 1, wicket: null },
    ]);
  });

  it('counts only the innings being played', () => {
    const lastMatch = innings([runs(6)]);
    const first = innings([runs(4)], { firstSeq: 2, instance: 2 });
    const second = innings([runs(1)], { firstSeq: 3, instance: 2, number: 2, target: 5 });
    expect(columnsOf([...lastMatch, ...first], [])[0]!.runs).toBe(4);
    expect(columnsOf([...lastMatch, ...first, ...second], [])[0]!.runs).toBe(1);
  });

  it('sets a chase beside the same over of the first innings', () => {
    const [card] = innings([...quiet, runs(2)]).reduce<Scorecard[]>(addToCards, []);
    const columns = columnsOf([], card!.overs);
    expect(columns.slice(0, 3).map(({ rival }) => rival)).toEqual([0, 2, null]);
  });
});
