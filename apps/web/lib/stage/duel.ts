import type { TeamColours } from '../teams';
import { Lens, mix } from './camera';
import { BATTER_Z, CONTACT, RUN_UP_MS, sceneTime, type Plan } from './delivery';
import { clamp, easeIn } from './ease';
import { drawBeams, drawStar } from './effects';
import { drawPlayer, type Player } from './figure';
import { batting, bowling, poseAt, running, STANCE } from './poses';
import { batterKit, runInPose } from './scene';
import { castShadows } from './shadow';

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
/** High enough to see the shadows on the ground. */
const CAMERA_UP = 6;
/** Where the back foot of the bowler lands. */
const CREASE_Z = -0.9;

/** Looks across the pitch, with the ground at `z` on `spot` and `scale` pixels to the metre. */
function fromTheSide(z: number, spot: Point, scale: number): Lens {
  const zoom = scale * Math.hypot(CAMERA_AWAY, CAMERA_UP);
  const camera = { from: [-CAMERA_AWAY, CAMERA_UP, z], at: [0, 0, z], zoom } as const;
  return new Lens(camera, spot, 1);
}

/** How far the bowler's follow-through carries him past the crease, in metres. */
const CARRIES_ON = 1.1;

/** Side by side when there is room, on a diagonal when there is not. */
function placed({ width, height, ledge }: Poster) {
  const wide = width > height;
  const scale = (height * (wide ? 0.62 : 0.32)) / 1.8;
  // on a phone he is further away, so he is a little smaller
  const farScale = wide ? scale : scale * 0.84;
  return {
    batter: { x: width * (wide ? 0.31 : 0.26), y: height * (wide ? 0.94 : 0.9) },
    // he lets go far enough back to pull up on his own side of the line
    bowler: {
      x: width * (wide ? 0.62 : 0.76) + CARRIES_ON * farScale,
      y: wide ? height * 0.94 : ledge,
    },
    scale,
    farScale,
  };
}

export function drawDuel(pen: Pen, poster: Poster, shot: Plan, t: number, gap: number): void {
  pen.clearRect(0, 0, poster.width, poster.height);
  const spots = placed(poster);
  const near = fromTheSide(BATTER_Z, spots.batter, spots.scale);
  const far = fromTheSide(CREASE_Z, spots.bowler, spots.farScale);
  const scene = sceneTime(shot, t);

  const called = shot.call && t >= shot.callAt ? t - shot.callAt : -1;
  drawBeams(pen, poster, performance.now(), called);
  const out = shot.ball.wicket !== null;
  const batter: Player = {
    pose: t < 0 ? STANCE : poseAt(batting(shot.stroke, CONTACT, out), scene),
    at: [0, 0, BATTER_Z],
    faces: -1,
    sideOn: true,
    kit: batterKit(poster.batting, shot.ball.batter),
  };
  castShadows(pen, near, batter, poster.batting.ink);
  drawStumps(pen, near, poster.batting, shot.bowledAt === null ? -1 : scene - shot.bowledAt);
  drawPlayer(pen, near, batter);

  const bowler: Player = {
    ...bowlerAt(shot, t, scene, t - gap),
    kit: batterKit(poster.bowling, shot.ball.bowler, { pads: undefined, headgear: 'hair' }),
  };
  // there is no ground to throw a shadow on when he is up on the letters
  if (poster.width > poster.height) castShadows(pen, far, bowler, poster.bowling.ink);
  drawPlayer(pen, far, bowler);

  const hand = far.see([0, 1.98, CREASE_Z + 0.62]);
  drawBall(pen, hand, near, shot, scene, poster);
  const hit = shot.stroke !== 'miss' && shot.stroke !== 'leave';
  const { x, y } = near.see([0, 0.5, BATTER_Z - 0.75]);
  const reach = spots.scale * (shot.ball.runsBat >= 4 ? 0.8 : 0.35);
  if (hit) drawStar(pen, { x, y }, reach, t, ['#ffffff', poster.batting.pop]);
}

/** When he turns to go back, and how long before the next ball he is running in again. */
const TURNS_AT = 1300;
const COMES_BACK = 650;

/** He bowls, reacts, and jogs back out of the picture in time to run in for the next ball. */
function bowlerAt(shot: Plan, t: number, scene: number, untilNext: number) {
  if (untilNext > -COMES_BACK) {
    const runUp = Math.min(1, clamp(1 + untilNext / RUN_UP_MS) / 0.72);
    const z = CREASE_Z - 6.6 * (1 - runUp);
    return { pose: runInPose(untilNext), at: [0, 0, z], faces: 1 } as const;
  }
  if (t > TURNS_AT) {
    const since = (t - TURNS_AT) / 1000;
    const z = CREASE_Z + CARRIES_ON - 1.6 * since - 5 * since ** 2;
    return { pose: running(since * 15), at: [0, 0, z], faces: -1 } as const;
  }
  return { pose: poseAt(bowling(shot.mood), scene), at: [0, 0, CREASE_Z], faces: 1 } as const;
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
    const rolls = Math.min(0.6, k * 1.6);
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
  const seenFor = shot.stroke === 'block' ? 450 : 1200;
  if (scene < 0 || scene > CONTACT + seenFor) return;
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
