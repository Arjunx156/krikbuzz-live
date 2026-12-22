import type { Lens, Spot, Vec3 } from './camera';

/**
 * Cel shading. Everything solid is painted in three flat tones, as if a floodlight stood above it
 * to the left: a lit edge, its own colour, and a shaded side.
 */
interface Tones {
  lit: string;
  base: string;
  shade: string;
}

/** Where the light comes from in the picture. y points down, so this is up and to the left. */
const LIGHT = { x: -0.62, y: -0.78 };

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** `a` with `k` of `b` mixed in. Both are #rrggbb. */
export function blend(a: string, b: string, k: number): string {
  const to = channels(b);
  const mixed = channels(a).map((from, i) => Math.round(from + (to[i]! - from) * k));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

// a match uses a few dozen colours, and mixing them again for every limb of every frame adds up
const known = new Map<string, Tones>();

/** Shadows lean towards `night`, the darkest colour of the world, so they never turn grey. */
export function tonesOf(base: string, night: string): Tones {
  const key = base + night;
  let tones = known.get(key);
  if (!tones) {
    const dark = base === night;
    tones = {
      base,
      lit: blend(base, '#ffffff', dark ? 0.34 : 0.5),
      shade: dark ? blend(base, '#000000', 0.4) : blend(base, night, 0.3),
    };
    known.set(key, tones);
  }
  return tones;
}

type Pen = CanvasRenderingContext2D;

/** A line with round ends that can be thicker at one end than the other. */
function capsule(pen: Pen, p: Spot, q: Spot, endP: number, endQ: number): void {
  const angle = Math.atan2(q.y - p.y, q.x - p.x);
  pen.beginPath();
  pen.arc(p.x, p.y, Math.max(0.4, endP), angle + Math.PI / 2, angle - Math.PI / 2);
  pen.arc(q.x, q.y, Math.max(0.4, endQ), angle - Math.PI / 2, angle + Math.PI / 2);
  pen.closePath();
  pen.fill();
}

const LIT_EDGE = 0.16;
const SHADED = 0.5;

/**
 * A lit limb is the same capsule three times: shade at full size, then the lit edge and the real
 * colour, each a little thinner and moved towards the light.
 */
export function limb(
  pen: Pen,
  lens: Lens,
  a: Vec3,
  b: Vec3,
  thickA: number,
  thickB: number,
  tones: Tones,
): void {
  const p = lens.see(a);
  const q = lens.see(b);
  const endP = thickA * p.scale;
  const endQ = thickB * q.scale;
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  // which way "sideways" is, and how squarely the light hits that side. A ball has no sideways
  const across = length < 1 ? LIGHT : { x: -(q.y - p.y) / length, y: (q.x - p.x) / length };
  const along = length < 1 ? { x: 0, y: 0 } : { x: across.y, y: -across.x };
  const facing = across.x * LIGHT.x + across.y * LIGHT.y;

  const layer = (colour: string, from: number, to: number) => {
    // `from` and `to` are the edges of this tone, as shares of the thickness on each side
    const middle = ((from + to) / 2) * Math.sign(facing);
    const half = (to - from) / 2;
    // pushed out to the tips as well, so the tones run along the limb and not around its ends
    const move = (spot: Spot, end: number, out: number): Spot => ({
      ...spot,
      x: spot.x + (across.x * middle + along.x * out * (1 - half)) * end,
      y: spot.y + (across.y * middle + along.y * out * (1 - half)) * end,
    });
    pen.fillStyle = colour;
    capsule(pen, move(p, endP, -1), move(q, endQ, 1), half * endP, half * endQ);
  };
  const lightness = Math.abs(facing);
  const shadedTo = -1 + SHADED * lightness;
  layer(tones.shade, -1, 1);
  if (Math.min(endP, endQ) > 3) layer(tones.lit, shadedTo, 1);
  layer(tones.base, shadedTo, 1 - LIT_EDGE * lightness);
}

/**
 * The same light on any closed shape up to a few metres wide. `path` traces it, `paint` fills it,
 * and `edge` is how wide the lit side is. `turned` is how far the pen is rotated, so the light
 * still comes from the same corner of the picture.
 */
export function solid(
  pen: Pen,
  path: () => void,
  paint: string | (() => void),
  night: string,
  edge: number,
  turned = 0,
): void {
  const x = LIGHT.x * Math.cos(turned) + LIGHT.y * Math.sin(turned);
  const y = LIGHT.y * Math.cos(turned) - LIGHT.x * Math.sin(turned);
  pen.save();
  pen.beginPath();
  path();
  pen.clip();
  if (typeof paint === 'string') {
    pen.fillStyle = paint;
    pen.fill();
  } else paint();
  // whatever the same shape leaves uncovered when it slides towards or away from the light
  const uncovered = (slide: number, colour: string, alpha: number) => {
    pen.save();
    pen.translate(x * slide, y * slide);
    pen.beginPath();
    pen.rect(-3, -3, 6, 6);
    path();
    pen.globalAlpha = alpha;
    pen.fillStyle = colour;
    pen.fill('evenodd');
    pen.restore();
  };
  uncovered(edge * 2.6, night, 0.3);
  uncovered(-edge, '#ffffff', 0.42);
  pen.restore();
}
