import { add, mix3, size, sub, times, type Vec3 } from './camera';
import { clamp } from './ease';
import type { Pose } from './poses';

export interface Stance {
  pose: Pose;
  /** Where they stand on the ground. */
  at: Vec3;
  /** 1 faces away from the camera, down the pitch. -1 faces back towards it. */
  faces: 1 | -1;
  /** Batters stand side-on, so their shoulders point along the pitch and not across it. */
  sideOn?: boolean;
}

interface Side {
  shoulder: Vec3;
  elbow: Vec3;
  hand: Vec3;
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  toe: Vec3;
}

export interface Skeleton {
  chest: Vec3;
  hips: Vec3;
  head: Vec3;
  left: Side;
  right: Side;
  bat: { grip: Vec3; toe: Vec3 } | null;
  /** The way the chest points. */
  front: Vec3;
  /** The way the eyes point. A batter turns his head to the bowler while he stands side-on. */
  looks: Vec3;
}

const ARM = 0.62;
const LEG = 0.94;

/** Bends a two-part limb: the joint sits off the straight line, towards `bend`. */
function joint(from: Vec3, to: Vec3, length: number, bend: Vec3): Vec3 {
  const reach = size(sub(to, from));
  const middle = mix3(from, to, 0.5);
  if (reach >= length) return middle;
  const out = Math.sqrt((length / 2) ** 2 - (reach / 2) ** 2);
  return add(middle, times(bend, out / (size(bend) || 1)));
}

/** Stands a pose on the ground, turns it the right way round and works out the elbows and knees. */
export function skeletonOf({ pose, at, faces, sideOn }: Stance): Skeleton {
  const place = ([right, up, forward]: Vec3): Vec3 => [
    at[0] + right * faces,
    at[1] + up,
    at[2] + forward * faces,
  ];
  const across = (width: number): Vec3 => (sideOn ? [0, 0, -width] : [width, 0, 0]);
  const front: Vec3 = sideOn ? [faces, 0, 0] : [0, 0, faces];

  const side = (name: 'left' | 'right'): Side => {
    const way = name === 'left' ? -1 : 1;
    const shoulder = place(add(pose.chest, across(0.21 * way)));
    const hip = place(add(pose.hips, across(0.1 * way)));
    const hand = place(pose[name].hand);
    const foot = place(pose[name].foot);
    const ankle = add(foot, [0, 0.09, 0]);
    // elbows hang down, until the hands go to the head and push them out sideways
    const flare = clamp((0.36 - size(sub(hand, place(pose.head)))) / 0.12);
    const outwards = sub(shoulder, place(pose.chest));
    const bend = mix3(add([0, -1, 0], times(front, -0.5)), times(outwards, 5), flare);
    return {
      shoulder,
      hand,
      hip,
      ankle,
      elbow: joint(shoulder, hand, ARM, bend),
      knee: joint(hip, ankle, LEG, front),
      toe: add(foot, add(times(front, 0.19), [0, 0.045, 0])),
    };
  };

  const grip = mix3(place(pose.left.hand), place(pose.right.hand), 0.5);
  const { bat } = pose;
  return {
    chest: place(pose.chest),
    hips: place(pose.hips),
    head: place(pose.head),
    left: side('left'),
    right: side('right'),
    bat: bat ? { grip, toe: add(grip, [bat[0] * faces, bat[1], bat[2] * faces]) } : null,
    front,
    looks: [0, 0, faces],
  };
}
