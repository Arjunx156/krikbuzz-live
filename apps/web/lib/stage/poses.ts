import { mix3, type Vec3 } from './camera';
import { overshoot, progress } from './ease';

/**
 * A pose is where the hips, chest, head, hands and feet are. Knees and elbows are worked out from
 * those (inverse kinematics), the way an animator poses a puppet.
 *
 * Points are [to the player's right, up, forward], in metres from the ground between the feet.
 * Every batter is drawn right-handed, so "right" is the off side.
 */
export interface Pose {
  hips: Vec3;
  chest: Vec3;
  head: Vec3;
  left: Limbs;
  right: Limbs;
  /** From the grip to the toe of the bat. */
  bat?: Vec3;
}

export type Fingers = 'fist' | 'open' | 'point';
interface Limbs {
  hand: Vec3;
  foot: Vec3;
  fingers?: Fingers;
}

type Row = [
  hips: Vec3,
  chest: Vec3,
  head: Vec3,
  leftHand: Vec3,
  rightHand: Vec3,
  leftFoot: Vec3,
  rightFoot: Vec3,
  bat?: Vec3,
];

const pose = ([hips, chest, head, lh, rh, lf, rf, bat]: Row): Pose => ({
  hips,
  chest,
  head,
  left: { hand: lh, foot: lf },
  right: { hand: rh, foot: rf },
  bat,
});

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const limb = (from: Limbs, to: Limbs): Limbs => ({
    hand: mix3(from.hand, to.hand, k),
    foot: mix3(from.foot, to.foot, k),
    fingers: k > 0.4 ? to.fingers : from.fingers,
  });
  return {
    hips: mix3(a.hips, b.hips, k),
    chest: mix3(a.chest, b.chest, k),
    head: mix3(a.head, b.head, k),
    left: limb(a.left, b.left),
    right: limb(a.right, b.right),
    bat: a.bat && b.bat ? mix3(a.bat, b.bat, k) : (b.bat ?? a.bat),
  };
}

/** Pose at time t from a list of [time, pose, easing], held before the first and after the last. */
type Key = [at: number, pose: Pose, ease?: (k: number) => number];

export function poseAt(keys: readonly Key[], t: number): Pose {
  const next = keys.findIndex(([at]) => at > t);
  if (next === 0) return keys[0]![1];
  if (next === -1) return keys.at(-1)![1];
  const [from, before] = keys[next - 1]!;
  const [to, after, ease = (k: number) => k] = keys[next]!;
  return mixPose(before, after, ease((t - from) / (to - from)));
}

/** One stride is one turn of `phase`, in radians. */
export function running(phase: number, withBat = false): Pose {
  const swing = Math.cos(phase);
  const lift = Math.sin(phase);
  const bob = 0.05 * Math.abs(Math.sin(phase));
  return pose([
    [0, 0.9 + bob, 0],
    [0, 1.42 + bob, 0.16],
    [0, 1.72 + bob, 0.24],
    [-0.3, 1.16 - 0.12 * swing, 0.12 - 0.4 * swing],
    [0.3, 1.16 + 0.12 * swing, 0.12 + 0.4 * swing],
    [-0.1, Math.max(0, 0.42 * lift), 0.55 * swing],
    [0.1, Math.max(0, -0.42 * lift), -0.55 * swing],
    withBat ? [0.1, -0.2, 0.75] : undefined,
  ]);
}

// --- bowler, facing the batter, right-arm over ------------------------------------------------

export const GATHER = pose([
  [0, 1.12, 0],
  [-0.04, 1.64, -0.06],
  [-0.04, 1.94, 0],
  [-0.12, 1.95, 0.3],
  [0.1, 1.5, 0.28],
  [-0.12, 0.62, 0.4],
  [0.1, 0.3, -0.35],
]);
const BACK_FOOT = pose([
  [0, 0.92, -0.1],
  [-0.1, 1.42, -0.26],
  [-0.12, 1.72, -0.16],
  [-0.2, 2.0, 0.24],
  [0.34, 1.02, -0.74],
  [-0.14, 0.62, 0.62],
  [0.1, 0, -0.32],
]);
const ARM_COMING_OVER = pose([
  [0, 0.9, 0.1],
  [-0.06, 1.42, 0.06],
  [-0.12, 1.72, 0.16],
  [-0.36, 1.5, 0.5],
  [0.3, 1.92, -0.34],
  [-0.1, 0.12, 0.86],
  [0.12, 0.05, -0.4],
]);
export const RELEASE = pose([
  [0, 0.88, 0.26],
  [-0.1, 1.38, 0.42],
  [-0.2, 1.66, 0.56],
  [-0.38, 1.12, 0.2],
  [0.2, 1.98, 0.62],
  [-0.08, 0, 0.84],
  [0.14, 0.24, -0.3],
]);
const FOLLOW_THROUGH = pose([
  [0, 0.84, 0.62],
  [-0.06, 1.16, 1.02],
  [-0.1, 1.38, 1.24],
  [-0.4, 1.34, 0.6],
  [-0.24, 0.72, 1.32],
  [-0.08, 0, 0.84],
  [0.18, 0.5, 0.56],
]);
const STEADY = pose([
  [0, 0.88, 1.1],
  [0, 1.38, 1.24],
  [0, 1.67, 1.32],
  [-0.32, 1.02, 1.42],
  [0.32, 1.02, 1.42],
  [-0.22, 0, 1.3],
  [0.22, 0, 0.95],
]);
const HANDS_ON_HEAD = pose([
  [0, 0.9, 1.1],
  [0, 1.42, 1.06],
  [0, 1.72, 1.08],
  [-0.13, 1.88, 1.06],
  [0.13, 1.88, 1.06],
  [-0.2, 0, 1.2],
  [0.2, 0, 1.0],
]);
/** Arms out and up, chest first. */
const CELEBRATE = pose([
  [0, 1.12, 1.1],
  [0, 1.64, 1.02],
  [0, 1.94, 1.04],
  [-0.52, 2.12, 1.0],
  [0.52, 2.12, 1.0],
  [-0.22, 0.42, 0.7],
  [0.22, 0.2, 1.4],
]);

export type BowlerMood = 'steady' | 'despair' | 'delight';
const MOODS: Record<BowlerMood, Pose> = {
  steady: STEADY,
  despair: HANDS_ON_HEAD,
  delight: CELEBRATE,
};

/** Milliseconds either side of letting the ball go. */
export const bowling = (mood: BowlerMood): Key[] => [
  [-300, GATHER],
  [-150, BACK_FOOT],
  [-60, ARM_COMING_OVER],
  [0, RELEASE],
  [150, FOLLOW_THROUGH],
  [480, STEADY],
  [760, MOODS[mood]],
];

// --- batter, facing the bowler ----------------------------------------------------------------

export const STANCE = pose([
  [-0.14, 0.82, 0],
  [0.04, 1.28, 0.02],
  [0.12, 1.56, 0.12],
  [0.22, 0.92, 0.02],
  [0.2, 0.82, -0.05],
  [0, 0, 0.28],
  [0, 0, -0.28],
  [0.06, -0.78, -0.16],
]);
const BACKLIFT = pose([
  [-0.12, 0.84, -0.06],
  [0.02, 1.32, -0.06],
  [0.12, 1.6, 0.08],
  [0.16, 1.22, -0.3],
  [0.14, 1.18, -0.4],
  [0.02, 0.1, 0.42],
  [0, 0, -0.3],
  [-0.06, 0.62, -0.5],
]);

/** Contact, then where the swing finishes. */
interface Stroke {
  contact: Pose;
  finish: Pose;
}

const DRIVE: Stroke = {
  contact: pose([
    [0, 0.76, 0.26],
    [0.16, 1.16, 0.5],
    [0.24, 1.42, 0.62],
    [0.4, 0.98, 0.72],
    [0.38, 0.88, 0.66],
    [0.12, 0, 0.8],
    [0, 0.04, -0.36],
    [0.02, -0.74, 0.2],
  ]),
  finish: pose([
    [0, 0.84, 0.3],
    [0.06, 1.34, 0.4],
    [0.1, 1.62, 0.5],
    [-0.06, 1.74, 0.56],
    [0.06, 1.68, 0.62],
    [0.12, 0, 0.8],
    [0, 0.14, -0.3],
    [-0.34, 0.5, -0.5],
  ]),
};
const PULL: Stroke = {
  contact: pose([
    [-0.1, 0.84, -0.1],
    [-0.02, 1.34, -0.02],
    [0.06, 1.62, 0.08],
    [0.34, 1.3, 0.46],
    [0.42, 1.28, 0.4],
    [-0.1, 0.12, 0.5],
    [0.06, 0, -0.34],
    [0.66, 0.02, 0.36],
  ]),
  finish: pose([
    [-0.1, 0.88, 0],
    [-0.1, 1.4, 0.02],
    [-0.02, 1.68, 0.1],
    [-0.42, 1.62, 0.06],
    [-0.34, 1.6, 0.16],
    [-0.2, 0, 0.4],
    [0.1, 0.08, -0.3],
    [-0.5, 0.2, -0.56],
  ]),
};
const CUT: Stroke = {
  contact: pose([
    [0, 0.82, -0.14],
    [0.18, 1.26, -0.06],
    [0.28, 1.52, 0.06],
    [0.66, 1.14, 0.06],
    [0.64, 1.1, -0.04],
    [0, 0, 0.3],
    [0.3, 0, -0.42],
    [0.66, -0.1, -0.24],
  ]),
  finish: pose([
    [0, 0.84, -0.1],
    [0.1, 1.32, 0],
    [0.18, 1.6, 0.1],
    [0.2, 1.5, 0.5],
    [0.28, 1.48, 0.44],
    [0, 0, 0.3],
    [0.3, 0, -0.42],
    [-0.4, 0.46, 0.42],
  ]),
};
const BLOCK: Stroke = {
  contact: pose([
    [0, 0.76, 0.24],
    [0.16, 1.14, 0.5],
    [0.24, 1.38, 0.64],
    [0.34, 1.02, 0.72],
    [0.3, 0.84, 0.66],
    [0.12, 0, 0.74],
    [0, 0.02, -0.3],
    [0.02, -0.78, -0.12],
  ]),
  finish: STANCE,
};
const DEJECTED = pose([
  [-0.05, 0.86, 0],
  [0.04, 1.3, 0.12],
  [0.08, 1.52, 0.3],
  [-0.24, 0.92, 0.1],
  [0.26, 0.92, 0.12],
  [-0.1, 0, 0.12],
  [0.12, 0, -0.12],
  [0.1, -0.8, 0.1],
]);

/** The end of a good drive, held for the cameras. */
export const DRIVEN = DRIVE.finish;

export type StrokeName = 'drive' | 'pull' | 'cut' | 'block' | 'miss' | 'leave';

/** The stroke that sends the ball that way. 0 is straight past the bowler, 90 is square on the off. */
export function strokeFor(angleDeg: number): StrokeName {
  if (angleDeg >= 55 && angleDeg < 180) return 'cut';
  return angleDeg >= 180 && angleDeg < 320 ? 'pull' : 'drive';
}

export function batting(stroke: StrokeName, contactAt: number, isOut: boolean): Key[] {
  if (stroke === 'leave')
    return [
      [0, STANCE],
      [160, BACKLIFT],
      [520, BACKLIFT],
      [820, STANCE],
    ];
  const { contact, finish } = { drive: DRIVE, miss: DRIVE, pull: PULL, cut: CUT, block: BLOCK }[
    stroke
  ];
  return [
    [0, STANCE],
    [contactAt - 120, BACKLIFT],
    [contactAt, contact],
    [contactAt + (stroke === 'block' ? 420 : 170), finish],
    [contactAt + 620, finish],
    [contactAt + 900, isOut ? DEJECTED : STANCE],
  ];
}

// --- everyone else ----------------------------------------------------------------------------

export const FIELDING = pose([
  [0, 0.74, -0.06],
  [0, 1.16, 0.16],
  [0, 1.42, 0.28],
  [-0.26, 0.66, 0.36],
  [0.26, 0.66, 0.36],
  [-0.28, 0, 0.02],
  [0.28, 0, 0.02],
]);

/** The umpire's signals, seen from the front. They are the game's own motion language. */
const signal = (leftHand: Vec3, rightHand: Vec3, fingers: Fingers = 'open'): Pose => ({
  hips: [0, 0.92, 0],
  chest: [0, 1.46, 0],
  head: [0, 1.7, 0.02],
  left: { hand: leftHand, foot: [-0.16, 0, 0], fingers },
  right: { hand: rightHand, foot: [0.16, 0, 0], fingers },
});
export const AT_EASE = signal([-0.26, 0.9, 0.06], [0.26, 0.9, 0.06]);
/** Hands on head. */
export const DESPAIR = signal([-0.13, 1.84, 0], [0.13, 1.84, 0], 'fist');
const BOTH_ARMS_UP = signal([-0.3, 2.1, 0.04], [0.3, 2.1, 0.04]);
const FINGER_UP = signal([-0.26, 0.9, 0.06], [0.24, 2.0, 0.16], 'point');
const ARMS_OUT = signal([-0.8, 1.44, 0.02], [0.8, 1.44, 0.02]);
const ONE_ARM_OUT = signal([-0.26, 0.9, 0.06], [0.8, 1.44, 0.02]);
const WAVE_OUT = signal([-0.26, 0.9, 0.06], [0.8, 1.52, 0.16]);
const WAVE_IN = signal([-0.26, 0.9, 0.06], [-0.22, 1.4, 0.46]);

export type Signal = 'four' | 'six' | 'out' | 'wide' | 'noball';

const SIGNALS: Record<Exclude<Signal, 'four'>, Pose> = {
  six: BOTH_ARMS_UP,
  out: FINGER_UP,
  wide: ARMS_OUT,
  noball: ONE_ARM_OUT,
};

/** A four is waved from side to side; every other signal is held. */
export function signalOf(call: Signal, since: number): Pose {
  if (call === 'four') {
    return mixPose(WAVE_IN, WAVE_OUT, 0.5 + 0.5 * Math.sin(since / 75));
  }
  return mixPose(AT_EASE, SIGNALS[call], overshoot(progress(since, 60, 300)));
}
