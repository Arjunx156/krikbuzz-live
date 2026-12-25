import { addToCards, type Delivery, type Scorecard } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { describeFocus, inFocus, sameFocus, type Focus } from '../lib/focus';
import { bowled, dot, innings, runs } from './balls';

const balls = innings([...Array<Delivery>(6).fill(dot), runs(4), bowled()]);
const [card] = balls.reduce<Scorecard[]>(addToCards, []);
const last = balls.at(-1)!;

describe('picking something out of the innings', () => {
  it.each<[string, Focus | null, boolean]>([
    ['nothing is picked', null, true],
    ['its over is', { over: 1 }, true],
    ['another over is', { over: 0 }, false],
    ['its batter is', { batter: 'Asha' }, true],
    ['the other batter is', { batter: 'Bela' }, false],
    ['its bowler is', { bowler: 'Chand' }, true],
    ['another bowler is', { bowler: 'Dev' }, false],
  ])('keeps or fades a ball when %s', (_, focus, kept) => {
    expect(inFocus(last, focus)).toBe(kept);
  });

  it('knows the same pick when it is made again', () => {
    expect(sameFocus({ over: 1 }, { over: 1 })).toBe(true);
    expect(sameFocus({ over: 1 }, { over: 2 })).toBe(false);
    expect(sameFocus({ batter: 'Asha' }, { bowler: 'Asha' })).toBe(false);
    expect(sameFocus({ over: 1 }, null)).toBe(false);
  });

  it.each<[Focus, string]>([
    [{ over: 0 }, 'Over 1: 0 runs'],
    [{ over: 1 }, 'Over 2: 4 runs, 1 out'],
    [{ over: 7 }, 'Over 8: 0 runs'],
    [{ batter: 'Asha' }, 'Asha: 4 from 8 balls'],
    [{ batter: 'Ravi Menon' }, 'Menon: 0 from 0 balls'],
    [{ bowler: 'Chand' }, 'Chand: 1/4 in 1.2'],
  ])('says what %j did', (focus, words) => {
    expect(describeFocus(focus, card!)).toBe(words);
  });
});
