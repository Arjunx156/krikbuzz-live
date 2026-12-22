import type { Delivery } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { ballAt, CENTRE, CONTACT, plan, ROPE, sceneTime, STUMPS_Z } from '../lib/stage/delivery';
import { bowled, dot, innings, runs, wide } from './balls';

const hit = (n: number, angleDeg: number): Delivery => ({
  ...runs(n),
  shot: { angleDeg, distance: n >= 4 ? 1 : 0.5 },
});
const planOf = (delivery: Delivery) => plan(innings([delivery])[0]!);
const end = (delivery: Delivery) => {
  const shot = planOf(delivery);
  return ballAt(shot, CONTACT + shot.travel);
};
const fromMiddle = ([x, , z]: readonly number[]) => Math.hypot(x! - CENTRE[0], z! - CENTRE[2]);

describe('the storyboard follows the ball data', () => {
  it.each([0, 45, 90, 180, 270, 330])('sends boundaries at %i degrees over the rope', (angle) => {
    expect(fromMiddle(end(hit(4, angle)))).toBeGreaterThan(ROPE);
    expect(fromMiddle(end(hit(6, angle)))).toBeGreaterThan(ROPE);
    expect(fromMiddle(end(hit(1, angle)))).toBeLessThan(ROPE);
  });

  it('keeps a four on the ground and a six in the air', () => {
    const peak = (delivery: Delivery) => {
      const shot = planOf(delivery);
      const heights = [0.25, 0.5, 0.75].map((k) => ballAt(shot, CONTACT + shot.travel * k)[1]);
      return Math.max(...heights);
    };
    expect(peak(hit(4, 90))).toBeLessThan(2);
    expect(peak(hit(6, 90))).toBeGreaterThan(10);
  });

  it('hits the stumps when the batter is bowled', () => {
    expect(end(bowled())[2]).toBeCloseTo(STUMPS_Z);
    expect(planOf(bowled()).bowledAt).not.toBeNull();
  });

  it('calls only what an umpire would signal', () => {
    const calls = [hit(4, 90), hit(6, 90), bowled(), wide, hit(1, 90), dot].map(
      (delivery) => planOf(delivery).call,
    );
    expect(calls).toEqual(['four', 'six', 'out', 'wide', null, null]);
  });

  it('freezes at contact, so the scene never runs backwards', () => {
    const shot = planOf(bowled());
    const times = Array.from({ length: 200 }, (_, i) => sceneTime(shot, i * 10));
    expect(times.every((time, i) => i === 0 || time >= times[i - 1]!)).toBe(true);
    expect(sceneTime(shot, CONTACT + 50)).toBe(CONTACT);
  });
});
