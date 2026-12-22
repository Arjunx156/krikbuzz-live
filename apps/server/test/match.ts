import type { Ball } from '@krikbuzz/shared';
import { newMatch, next } from '../src/sim/engine';
import { createRng } from '../src/sim/rng';
import type { Outcome } from '../src/sim/weights';

/** Bowls a match with the real engine, up to `count` balls. The same seed is the same match. */
export function bowlMatch(seed: number, count = Infinity, script: Outcome[] = []): Ball[] {
  const rng = createRng(seed);
  const balls: Ball[] = [];
  let state = newMatch('demo', 1);
  while (state.result === null && balls.length < count) {
    const step = next(state, rng, script[balls.length]);
    state = step.state;
    balls.push({
      type: 'ball',
      seq: balls.length + 1,
      ...step.ball,
      commentary: null,
      commentarySource: null,
      sentAt: 0,
    });
  }
  return balls;
}
