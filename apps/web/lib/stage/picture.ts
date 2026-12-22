import type { TeamColours } from '../teams';
import { Lens, type Vec3 } from './camera';
import { cameraAt, type Plan } from './delivery';

export type Pen = CanvasRenderingContext2D;

export interface Moment {
  /** The delivery on screen, or null before the first one arrives. */
  plan: Plan | null;
  /** Milliseconds since it left the hand. */
  t: number;
  /** Expected gap between deliveries. */
  interval: number;
  /** Fans connected right now. One lit seat in the crowd each. */
  fans: number;
  /** Who is in the middle. */
  cast: { batter: string; nonStriker: string; bowler: string };
  /** Milliseconds that never start again, for things that move all the time. */
  clock: number;
}

export interface Picture {
  width: number;
  height: number;
  /** Where the camera aims, as a share of the picture. */
  aim: { x: number; y: number };
  /** Whose colours the ground wears. A wicket turns these round. */
  batting: TeamColours;
  bowling: TeamColours;
  /** What the players wear, which never changes. */
  kits: { batting: TeamColours; bowling: TeamColours };
  /** What the boards say about the match, like "PAN v HAW". */
  names: string;
}

export const lensFor = (picture: Picture, { plan, t, interval }: Moment): Lens =>
  new Lens(
    cameraAt(plan, t, interval),
    { x: picture.width * picture.aim.x, y: picture.height * picture.aim.y },
    picture.height,
  );

export const circle = (centre: Vec3, radius: number, points: number): Vec3[] =>
  Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2;
    return [centre[0] + Math.sin(angle) * radius, centre[1], centre[2] + Math.cos(angle) * radius];
  });

/** Fills a flat shape, leaving out whatever is behind the camera. */
export function fill(pen: Pen, lens: Lens, shape: readonly Vec3[], colour: string): void {
  const [first, ...rest] = lens.outline(shape);
  if (!first) return;
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(first.x, first.y);
  rest.forEach(({ x, y }) => pen.lineTo(x, y));
  pen.fill();
}
