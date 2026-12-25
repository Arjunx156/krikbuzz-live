import type { Ball, Shot } from '@krikbuzz/shared';

/** The ground in the picture is 66 m from the middle to the rope, and here that is 100. */
const ROPE = 100;
/** The batter stands at one end of the pitch, not in the middle of the ground. */
const CREASE = (8.84 / 66) * ROPE;
/** A six keeps going past the rope. */
const OVER_THE_ROPE = 1.07;

/** A ball that was hit, and where it ended up. */
export interface Line {
  ball: Ball;
  x: number;
  y: number;
}

/** Where a shot ended up, as seen from above with the bowler at the top. */
export function landing({ angleDeg, distance }: Shot, runs: number): { x: number; y: number } {
  const angle = (angleDeg * Math.PI) / 180;
  const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
  // how far it is to the rope from the crease in that direction
  const toRope = -CREASE * dy + Math.sqrt((CREASE * dy) ** 2 + ROPE ** 2 - CREASE ** 2);
  const length = toRope * (runs === 6 ? OVER_THE_ROPE : distance);
  const round = (n: number) => Math.round(n * 10) / 10;
  return { x: round(dx * length), y: round(CREASE + dy * length) };
}

export const FROM = { x: 0, y: CREASE };

/** Every shot of the innings being played, oldest first. A catch counts: it was hit somewhere. */
export function shotsOf(balls: Ball[]): Line[] {
  const last = balls.at(-1);
  if (!last) return [];
  return balls
    .filter((b) => b.shot && b.innings === last.innings && b.instance === last.instance)
    .map((ball) => ({ ball, ...landing(ball.shot!, ball.runsBat) }));
}
