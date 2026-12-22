import type { Lens, Vec3 } from './camera';
import { skeletonOf, type Stance } from './skeleton';

type Pen = CanvasRenderingContext2D;

/**
 * Two banks of floodlights, so everybody throws two shadows. Each is how far the shadow of a point
 * one metre up lands from the point below it, across and along the pitch.
 */
const BANKS = [
  { across: 1.15, along: 0.5, alpha: 0.26 },
  { across: -0.8, along: 0.9, alpha: 0.13 },
];

/** The same skeleton, pressed flat on the grass, so the shadow swings the bat too. */
export function castShadows(pen: Pen, lens: Lens, stance: Stance, night: string): void {
  const bones = skeletonOf(stance);
  const limbs: [a: Vec3, b: Vec3, thick: number][] = [
    [bones.hips, bones.chest, 0.19],
    [bones.chest, bones.head, 0.11],
    [bones.head, bones.head, 0.15],
  ];
  for (const side of [bones.left, bones.right]) {
    limbs.push(
      [side.shoulder, side.elbow, 0.08],
      [side.elbow, side.hand, 0.06],
      [side.hip, side.knee, 0.11],
      [side.knee, side.ankle, 0.09],
    );
  }
  if (bones.bat) limbs.push([bones.bat.grip, bones.bat.toe, 0.06]);

  for (const { across, along, alpha } of BANKS) {
    const down = ([x, y, z]: Vec3): Vec3 => [x + y * across, 0.01, z + y * along];
    pen.globalAlpha = alpha;
    pen.fillStyle = night;
    // one path for the whole body, so overlapping limbs don't get darker
    pen.beginPath();
    for (const [a, b, thick] of limbs) addStrip(pen, lens, down(a), down(b), thick);
    pen.fill();
  }
  pen.globalAlpha = 1;
}

/** A flat strip on the ground with pointed ends. */
function addStrip(pen: Pen, lens: Lens, a: Vec3, b: Vec3, half: number): void {
  const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const [x, z] = length < 0.01 ? [1, 0] : [(b[0] - a[0]) / length, (b[2] - a[2]) / length];
  const point = (from: Vec3, along: number, side: number): Vec3 => [
    from[0] + (x * along - z * side) * half,
    0.01,
    from[2] + (z * along + x * side) * half,
  ];
  // always the same way round, or overlapping strips would cut holes in each other
  const spots = lens.outline([
    point(a, -1, 0),
    point(a, -0.4, 0.9),
    point(b, 0.4, 0.9),
    point(b, 1, 0),
    point(b, 0.4, -0.9),
    point(a, -0.4, -0.9),
  ]);
  spots.forEach(({ x: left, y }, i) => (i === 0 ? pen.moveTo(left, y) : pen.lineTo(left, y)));
  pen.closePath();
}
