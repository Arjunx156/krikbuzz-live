import type { TeamColours } from '../teams';
import { add, Lens, mix, type Vec3 } from './camera';
import { BATTER_Z, CONTACT, RUN_UP_MS, sceneTime, type Plan } from './delivery';
import { clamp, easeIn } from './ease';
import { drawPlayer } from './figure';
import { batting, bowling, poseAt, running, STANCE } from './poses';
import { batterKit, runInPose } from './scene';

/**
 * The home page poster: bowler against batter, seen from the side, each standing on their own
 * team's colour. It has two cameras, one per player, so they can be placed freely and still share
 * one ball.
 */
export interface Poster {
  width: number;
  height: number;
  /** Top of the bowling side's name. On a phone the bowler runs along it. */
  ledge: number;
  batting: TeamColours;
  bowling: TeamColours;
}

interface Point {
  x: number;
  y: number;
}
type Pen = CanvasRenderingContext2D;

const CAMERA_AWAY = 30;
/** Where the back foot of the bowler lands. */
const CREASE_Z = -0.9;

/** Looks across the pitch, with the ground at `z` on `spot` and `scale` pixels to the metre. */
const fromTheSide = (z: number, spot: Point, scale: number): Lens =>
  new Lens(
    { from: [-CAMERA_AWAY, 1, z], at: [0, 1, z], zoom: scale * CAMERA_AWAY },
    { x: spot.x, y: spot.y - scale },
    1,
  );

/** How far the bowler's follow-through carries him past the crease, in metres. */
const CARRIES_ON = 1.1;

/** Side by side when there is room, on a diagonal when there is not. */
function placed({ width, height, ledge }: Poster) {
  const wide = width > height;
  const scale = (height * (wide ? 0.54 : 0.31)) / 1.8;
  // on a phone he is further away, so he is a little smaller
  const farScale = wide ? scale : scale * 0.9;
  return {
    batter: { x: width * (wide ? 0.31 : 0.3), y: height * (wide ? 0.93 : 0.9) },
    // he lets go far enough back to pull up on his own side of the line
    bowler: { x: width * 0.6 + CARRIES_ON * farScale, y: wide ? height * 0.93 : ledge },
    scale,
    farScale,
  };
}

export function drawDuel(pen: Pen, poster: Poster, shot: Plan, t: number, gap: number): void {
  pen.clearRect(0, 0, poster.width, poster.height);
  const { batter, bowler, scale, farScale } = placed(poster);
  const near = fromTheSide(BATTER_Z, batter, scale);
  const far = fromTheSide(CREASE_Z, bowler, farScale);
  const scene = sceneTime(shot, t);

  drawShadow(pen, near.see([0, 0, BATTER_Z]), scale, poster.batting.shade);
  drawStumps(pen, near, poster.batting, shot.bowledAt === null ? -1 : scene - shot.bowledAt);
  const out = shot.ball.wicket !== null;
  drawPlayer(pen, near, {
    pose: t < 0 ? STANCE : poseAt(batting(shot.stroke, CONTACT, out), scene),
    at: [0, 0, BATTER_Z],
    faces: -1,
    sideOn: true,
    kit: batterKit(poster.batting, 0),
  });

  // the bowler reacts to this ball, then turns up again for the next one
  const untilNext = t - gap;
  const runningIn = untilNext > -RUN_UP_MS;
  const runUp = clamp(1 + untilNext / RUN_UP_MS);
  const z = runningIn ? CREASE_Z - 6.6 * (1 - Math.min(1, runUp / 0.72)) : CREASE_Z;
  const pose = runningIn
    ? runInPose(untilNext)
    : t < 0
      ? running(0)
      : poseAt(bowling(shot.mood), scene);
  const at: Vec3 = [0, 0, z];
  // there is no ground to throw a shadow on when he is up on the letters
  if (poster.width > poster.height)
    drawShadow(pen, far.see(add(at, [0, 0, 0.5])), scale, poster.bowling.shade);
  drawPlayer(pen, far, {
    pose,
    at,
    faces: 1,
    kit: { ...batterKit(poster.bowling, 1), pads: undefined },
  });

  const hand = far.see([0, 1.98, CREASE_Z + 0.62]);
  drawBall(pen, hand, near, shot, scene, poster);
}

function drawShadow(pen: Pen, { x, y }: Point, scale: number, colour: string): void {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.ellipse(x, y, scale * 0.5, scale * 0.06, 0, 0, Math.PI * 2);
  pen.fill();
}

/** Drawn a little apart, or from the side the three would hide each other. */
function drawStumps(pen: Pen, lens: Lens, { on, pop }: TeamColours, sinceMs: number): void {
  const since = Math.max(0, sinceMs) / 1000;
  pen.lineCap = 'round';
  [0, 1, 2].forEach((i) => {
    const foot = lens.see([
      0,
      Math.max(0, i * 1.6 * since - 3 * since ** 2),
      BATTER_Z + 0.46 + i * 0.11,
    ]);
    const lean = since * (3.4 + i * 1.3);
    const length = 0.76 * foot.scale;
    const x = foot.x - Math.min(1.4, since * (1 + i)) * foot.scale;
    const line = (from: number, to: number, colour: string) => {
      const spot = (k: number): [number, number] => [
        x - Math.sin(lean) * length * k,
        foot.y - Math.cos(lean) * length * k,
      ];
      pen.strokeStyle = colour;
      pen.lineWidth = 0.055 * foot.scale;
      pen.beginPath();
      pen.moveTo(...spot(from));
      pen.lineTo(...spot(to));
      pen.stroke();
    };
    line(0, 1, on);
    line(0.97, 1, pop);
  });
}

/** Where the ball is and how big: hand, bounce, bat, and then out of the picture. */
function ballAt(hand: Point, near: Lens, shot: Plan, scene: number) {
  const bat = near.see([0, 0.5, BATTER_Z - 0.75]);
  const ground = near.see([0, 0.05, BATTER_Z]).y;
  const metre = bat.scale;
  if (scene < CONTACT) {
    const k = scene / CONTACT;
    const x = mix(hand.x, bat.x, k);
    const bounce = 0.68;
    const y =
      k < bounce
        ? mix(hand.y, ground, easeIn(k / bounce) * 0.4 + (k / bounce) * 0.6)
        : mix(ground, bat.y, (k - bounce) / (1 - bounce));
    return { x, y, size: 1 };
  }
  const k = (scene - CONTACT) / 1000;
  const missed = shot.stroke === 'miss' || shot.stroke === 'leave';
  if (missed) return { x: bat.x - k * 14 * metre, y: bat.y - 0.2 * metre, size: 1 };
  if (shot.stroke === 'block') {
    const rolls = Math.min(1, k * 2);
    return { x: bat.x + rolls * metre, y: mix(bat.y, ground, Math.min(1, k * 6)), size: 1 };
  }
  // a hit comes at the camera, so it grows as it leaves
  const way = shot.stroke === 'pull' ? -1 : 1;
  const rise = shot.call === 'six' || shot.ball.wicket ? 9 * k - 2.4 * k * k : 1.1 * k;
  return { x: bat.x + way * 5.5 * k * metre, y: bat.y - rise * metre, size: 1 + 5 * k };
}

function drawBall(
  pen: Pen,
  hand: Point,
  near: Lens,
  shot: Plan,
  scene: number,
  { batting: home }: Poster,
): void {
  if (scene < 0 || scene > CONTACT + 1200) return;
  const spots = Array.from({ length: 10 }, (_, i) => scene - i * 9)
    .filter((then) => then >= 0)
    .map((then) => ballAt(hand, near, shot, then));
  const radius = near.see([0, 0, BATTER_Z]).scale * 0.075;
  pen.fillStyle = home.pop;
  // the streak behind it, thinner and fainter towards the end
  spots.reverse().forEach(({ x, y, size }, i) => {
    const k = (i + 1) / spots.length;
    pen.globalAlpha = k === 1 ? 1 : k * 0.3;
    pen.beginPath();
    pen.arc(x, y, radius * size * mix(0.3, 1, k), 0, Math.PI * 2);
    pen.fill();
  });
  pen.globalAlpha = 1;
}

/** The moment worth freezing for people who have turned animation off. */
export const POSTER_STILL_AT = CONTACT + 30;
