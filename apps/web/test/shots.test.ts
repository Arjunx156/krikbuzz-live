import type { Shot } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { FROM, landing, shotsOf } from '../lib/shots';
import { dot, innings, runs } from './balls';

const fromMiddle = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y);
const hit = (n: number, shot: Shot) => ({ ...runs(n), shot });

describe('where a shot lands', () => {
  it.each([0, 45, 90, 135, 180, 225, 270, 315])('a four at %s degrees stops at the rope', (a) => {
    expect(fromMiddle(landing({ angleDeg: a, distance: 1 }, 4))).toBeCloseTo(100, 0);
  });

  it('a six goes over the rope, in every direction', () => {
    for (let angleDeg = 0; angleDeg < 360; angleDeg += 15) {
      expect(fromMiddle(landing({ angleDeg, distance: 1 }, 6))).toBeGreaterThan(100);
    }
  });

  it('goes the way the ball data says, seen from above with the bowler at the top', () => {
    expect(landing({ angleDeg: 0, distance: 1 }, 4).y).toBeLessThan(FROM.y);
    expect(landing({ angleDeg: 90, distance: 0.5 }, 1).x).toBeGreaterThan(0);
    expect(landing({ angleDeg: 180, distance: 1 }, 4).y).toBeGreaterThan(FROM.y);
    expect(landing({ angleDeg: 270, distance: 0.5 }, 1).x).toBeLessThan(0);
  });
});

describe('the shots of an innings', () => {
  const single = hit(1, { angleDeg: 90, distance: 0.4 });
  const six = hit(6, { angleDeg: 330, distance: 1 });

  it('leaves out balls that were not hit anywhere', () => {
    expect(shotsOf(innings([dot, single, dot, six])).map((line) => line.ball.runsBat)).toEqual([
      1, 6,
    ]);
  });

  it('starts again with a new innings', () => {
    const first = innings([single, single]);
    const second = innings([six], { firstSeq: 3, number: 2, target: 3 });
    expect(shotsOf([...first, ...second]).map((line) => line.ball.seq)).toEqual([3]);
  });

  it('is empty before the first ball', () => {
    expect(shotsOf([])).toEqual([]);
  });
});
