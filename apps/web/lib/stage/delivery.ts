import type { Ball } from '@krikbuzz/shared';
import { mix, mix3, mixCamera, sub, unit, type Camera, type Vec3 } from './camera';
import { clamp, easeInOut, easeOut, noise, progress } from './ease';
import { strokeFor, type BowlerMood, type Signal, type StrokeName } from './poses';

/**
 * The storyboard of one delivery. Everything is a function of (ball, t), with t in milliseconds
 * since the ball left the bowler's hand, so a replay is the same call with the clock wound back.
 *
 *   bowler runs in  |  release  bounce  contact  |  the shot, the camera and the call
 *        t < 0      |     0      150      290    |  up to about 1900
 */
const BOUNCE = 150;
export const CONTACT = 290;
/** The frame holds for a moment when bat meets ball. It is what makes a hit feel like a hit. */
const HIT_STOP = 60;
export const RUN_UP_MS = 900;

export const CENTRE: Vec3 = [0, 0, 10];
export const ROPE = 62;
export const BATTER_Z = 18.9;
export const STUMPS_Z = 20.1;
const HAND: Vec3 = [0.2, 2.0, 0.7];
const PITCHES_AT: Vec3 = [-0.12, 0.04, 13.4];
const BAT_FACE: Vec3 = [-0.36, 0.5, BATTER_Z - 0.75];

type Call = Signal | null;

export interface Plan {
  ball: Ball;
  stroke: StrokeName;
  mood: BowlerMood;
  call: Call;
  /** When the call appears, on the wall clock. */
  callAt: number;
  /** Where the ball ends up on the ground, or in someone's hands. */
  lands: Vec3;
  /** Peak height of a lofted shot. */
  loft: number;
  /** How long the ball travels after contact, in scene time. */
  travel: number;
  /** When the stumps go, in scene time. Null if they stay up. */
  bowledAt: number | null;
}

/** Straight past the bowler is towards the camera, and the off side is to the left of the picture. */
const towards = (angleDeg: number, metres: number): Vec3 => {
  const angle = (angleDeg * Math.PI) / 180;
  return [-Math.sin(angle) * metres, 0, BATTER_Z - Math.cos(angle) * metres];
};

/** The same spot, but up in the air: a hand, or a seat in the stand. */
const into = ([x, , z]: Vec3, height: number): Vec3 => [x, height, z];

/** Wickets and dots carry no shot, so the same ball always gets the same made-up direction. */
const anyAngle = (ball: Ball) => 40 + noise(ball.seq) * 280;

/** How far the rope is from the batter in a direction, since the pitch is not a point. */
function toRope(angleDeg: number): number {
  const [x, , z] = towards(angleDeg, 1);
  const dz = z - BATTER_Z;
  const offset = BATTER_Z - CENTRE[2];
  // the positive root of |offset + d * direction| = ROPE
  const b = offset * dz;
  return -b + Math.sqrt(b * b - offset * offset * (x * x + dz * dz) + ROPE * ROPE);
}

export function plan(ball: Ball): Plan {
  const angle = ball.shot?.angleDeg ?? anyAngle(ball);
  const rope = toRope(angle);
  const base: Plan = {
    ball,
    stroke: strokeFor(angle),
    mood: 'steady',
    call: null,
    callAt: CONTACT + 150,
    lands: towards(angle, rope * 0.12),
    loft: 0,
    travel: 700,
    bowledAt: null,
  };
  if (ball.wicket) return planWicket(ball, base, angle, rope);
  if (ball.extra?.type === 'wide') {
    return { ...base, stroke: 'leave', call: 'wide', lands: [-1.5, 0.9, 31], travel: 320 };
  }
  const call = ball.extra?.type === 'noball' ? ('noball' as const) : null;
  switch (ball.runsBat) {
    case 6:
      return {
        ...base,
        mood: 'despair',
        call: 'six',
        callAt: CONTACT + 640,
        lands: into(towards(angle, rope + 20), 11),
        loft: 21,
        travel: 950,
      };
    case 4:
      return {
        ...base,
        mood: 'despair',
        call: 'four',
        callAt: CONTACT + 560,
        lands: towards(angle, rope + 3),
        loft: 1.2,
        travel: 640,
      };
    case 0: {
      // byes and leg byes run away behind; a true dot is blocked or missed
      if (ball.extra && call === null) {
        return { ...base, stroke: 'miss', lands: towards(170, 26), travel: 800 };
      }
      return noise(ball.seq + 0.5) > 0.4
        ? { ...base, call, stroke: 'block', lands: towards(angle, 5), travel: 600 }
        : { ...base, call, stroke: 'miss', lands: [-0.5, 0.8, 31], travel: 340 };
    }
    default: {
      const share = clamp(ball.shot?.distance ?? 0.4, 0.2, 0.92);
      return { ...base, call, lands: towards(angle, rope * share), loft: 0.5, travel: 900 };
    }
  }
}

function planWicket(ball: Ball, base: Plan, angle: number, rope: number): Plan {
  const out: Plan = { ...base, mood: 'delight', call: 'out', callAt: CONTACT + 520 };
  switch (ball.wicket!.kind) {
    case 'bowled':
      return {
        ...out,
        stroke: 'miss',
        lands: [0.1, 0.45, STUMPS_Z],
        travel: 60,
        bowledAt: CONTACT + 60,
      };
    case 'lbw':
      return { ...out, stroke: 'miss', lands: [-0.2, 0, BATTER_Z - 1.4], travel: 260 };
    case 'stumped':
      return {
        ...out,
        stroke: 'miss',
        lands: [0, 0.6, STUMPS_Z + 0.5],
        travel: 180,
        bowledAt: CONTACT + 260,
      };
    case 'runout':
      return {
        ...out,
        lands: towards(angle, rope * 0.4),
        travel: 460,
        bowledAt: CONTACT + 480,
        callAt: CONTACT + 760,
      };
    case 'caught':
      return {
        ...out,
        lands: into(towards(angle, rope * 0.55), 1.9),
        loft: 11,
        travel: 760,
        callAt: CONTACT + 720,
      };
  }
}

/** Wall clock to scene clock: a freeze at contact, then slow motion while the stumps fly. */
export function sceneTime({ bowledAt }: Plan, t: number): number {
  if (t <= CONTACT) return t;
  let scene = Math.max(CONTACT, t - HIT_STOP);
  if (bowledAt !== null && scene > bowledAt) scene = bowledAt + (scene - bowledAt) * 0.42;
  return scene;
}

export function ballAt(shot: Plan, scene: number): Vec3 {
  if (scene <= 0) return HAND;
  if (scene < BOUNCE) {
    const k = scene / BOUNCE;
    const [x, y, z] = mix3(HAND, PITCHES_AT, k);
    return [x, y + 0.35 * Math.sin(Math.PI * k), z];
  }
  const wide = shot.call === 'wide';
  const meets: Vec3 = wide ? [-1.35, 0.8, BATTER_Z] : BAT_FACE;
  if (scene < CONTACT) {
    const k = progress(scene, BOUNCE, CONTACT);
    const [x, y, z] = mix3(PITCHES_AT, meets, k);
    return [x, y + 0.16 * Math.sin(Math.PI * k), z];
  }
  const k = progress(scene, CONTACT, CONTACT + shot.travel);
  // along the ground the ball slows down; in the air it hangs
  const along = shot.loft > 5 ? mix(k, easeOut(k), 0.35) : 1 - (1 - k) ** 1.8;
  const [x, y, z] = mix3(meets, shot.lands, along);
  const height = shot.loft * 4 * along * (1 - along);
  const skips = shot.loft < 5 ? 0.5 * Math.abs(Math.sin(k * 9)) * (1 - k) : 0;
  return [x, Math.max(0.06, y + height + skips), z];
}

// --- the camera -------------------------------------------------------------------------------

/**
 * The view every cricket fan knows: far back behind the bowler on a long lens, which squeezes the
 * pitch so bowler and batter are both big.
 */
const LONG_LENS: Camera = { from: [-3.4, 3.1, -38], at: [0, 1.35, 9], zoom: 7.4 };
export const PUSHED_IN: Camera = { from: [-3.1, 2.9, -36], at: [-0.2, 1.4, 11], zoom: 8.2 };

export function cameraAt(shot: Plan | null, t: number, interval: number): Camera {
  // a slow push in while the bowler runs up, so letting go has something to release
  const untilNext = t - interval;
  if (!shot || untilNext > -RUN_UP_MS) {
    return mixCamera(LONG_LENS, PUSHED_IN, easeInOut(progress(untilNext, -RUN_UP_MS, 0)));
  }
  const scene = sceneTime(shot, t);
  if (t < CONTACT + HIT_STOP) return PUSHED_IN;
  return followShot(shot, scene);
}

/** After contact. Big shots cut to a second camera behind the batter, as television does. */
function followShot(shot: Plan, scene: number): Camera {
  const ball = ballAt(shot, scene);
  const k = progress(scene, CONTACT, CONTACT + shot.travel);
  const kind = shot.ball.wicket?.kind;

  if (shot.bowledAt !== null && kind !== 'runout') {
    // crash zoom on the stumps, a little to the left of the umpire's window
    const closer: Camera = { from: [-3.1, 2.6, -36], at: [0.5, 0.9, STUMPS_Z], zoom: 15.5 };
    return mixCamera(PUSHED_IN, closer, easeOut(progress(scene, CONTACT, CONTACT + 180)));
  }
  if (shot.call === 'six' || shot.call === 'four' || kind === 'caught') {
    // a cut to the camera behind the batter: it tilts with the ball but keeps the stand in view
    const [dx, , dz] = unit(sub([shot.lands[0], 0, shot.lands[2]], [0, 0, BATTER_Z]));
    const lofted = shot.loft > 5;
    const back = lofted ? 26 : 20;
    const stand: Vec3 = [dx * 60, lofted ? 12 : 1, BATTER_Z + dz * 60];
    return {
      from: [-dx * back, lofted ? 4 : 9, BATTER_Z - dz * back],
      at: mix3(stand, ball, lofted ? 0.3 : 0.45),
      zoom: mix(1.35, lofted ? 2.1 : 2.5, easeInOut(k)),
    };
  }
  // singles and dots stay on the long lens and only widen enough to show the running. The camera
  // leans towards the ball, but never so far that the batters leave the picture
  const lean = clamp(ball[0] * 0.12, -1.4, 1.4);
  const wide: Camera = { from: [-3.6, 4.6, -38], at: [lean, 1.4, 11], zoom: 5.4 };
  const amount = shot.ball.runsBat > 0 || kind === 'runout' ? 1 : 0.25;
  return mixCamera(PUSHED_IN, wide, amount * easeInOut(progress(scene, CONTACT, CONTACT + 420)));
}
