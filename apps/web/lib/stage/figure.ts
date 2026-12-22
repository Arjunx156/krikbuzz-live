import { add, mix3, size, sub, times, type Lens, type Vec3 } from './camera';
import type { Pose } from './poses';

export interface Kit {
  shirt: string;
  trousers: string;
  skin: string;
  /** Hair, cap or helmet. */
  top: string;
  /** Umpires wear a wide-brimmed hat. */
  hat?: boolean;
  /** Batters and keepers only. */
  pads?: string;
}

export interface Player {
  pose: Pose;
  /** Where they stand on the ground. */
  at: Vec3;
  /** 1 faces away from the camera, down the pitch. -1 faces back towards it. */
  faces: 1 | -1;
  /** Batters stand side-on, so their shoulders point along the pitch and not across it. */
  sideOn?: boolean;
  kit: Kit;
}

/** Bends a two-part limb: the joint sits off the straight line, towards `bend`. */
function joint(from: Vec3, to: Vec3, length: number, bend: Vec3): Vec3 {
  const reach = size(sub(to, from));
  const middle = mix3(from, to, 0.5);
  if (reach >= length) return middle;
  const out = Math.sqrt((length / 2) ** 2 - (reach / 2) ** 2);
  return add(middle, times(bend, out / (size(bend) || 1)));
}

/** A line with round ends that can be thicker at one end than the other. */
function limb(
  pen: CanvasRenderingContext2D,
  lens: Lens,
  a: Vec3,
  b: Vec3,
  thickA: number,
  thickB: number,
  colour: string,
): void {
  const p = lens.see(a);
  const q = lens.see(b);
  const angle = Math.atan2(q.y - p.y, q.x - p.x);
  pen.fillStyle = colour;
  pen.beginPath();
  pen.arc(p.x, p.y, Math.max(0.4, thickA * p.scale), angle + Math.PI / 2, angle - Math.PI / 2);
  pen.arc(q.x, q.y, Math.max(0.4, thickB * q.scale), angle - Math.PI / 2, angle + Math.PI / 2);
  pen.closePath();
  pen.fill();
}

const UPPER_AND_LOWER_ARM = 0.62;
const THIGH_AND_SHIN = 0.94;

export function drawPlayer(pen: CanvasRenderingContext2D, lens: Lens, player: Player): void {
  const { pose, at, faces, sideOn, kit } = player;
  // pose space is [right, up, forward]; turn it to face the right way and stand it on the ground
  const place = ([right, up, forward]: Vec3): Vec3 => [
    at[0] + right * faces,
    at[1] + up,
    at[2] + forward * faces,
  ];
  const across = (width: number): Vec3 => (sideOn ? [0, 0, -width] : [width, 0, 0]);
  const front: Vec3 = sideOn ? [faces, 0, 0] : [0, 0, faces];

  const chest = place(pose.chest);
  const hips = place(pose.hips);
  const shoulder = {
    left: place(add(pose.chest, across(-0.2))),
    right: place(add(pose.chest, across(0.2))),
  };
  const hip = {
    left: place(add(pose.hips, across(-0.11))),
    right: place(add(pose.hips, across(0.11))),
  };

  // farthest first, so nearer limbs cover the ones behind
  const parts: { depth: number; draw: () => void }[] = [];
  const part = (where: Vec3, draw: () => void) =>
    parts.push({ depth: lens.see(where).depth, draw });

  for (const side of ['left', 'right'] as const) {
    const foot = place(pose[side].foot);
    const ankle = add(foot, [0, 0.08, 0]);
    const knee = joint(hip[side], ankle, THIGH_AND_SHIN, front);
    part(mix3(hip[side], knee, 0.7), () => {
      limb(pen, lens, hip[side], knee, 0.115, 0.085, kit.trousers);
      limb(pen, lens, knee, ankle, 0.085, 0.055, kit.trousers);
      if (kit.pads) limb(pen, lens, mix3(hip[side], knee, 0.72), ankle, 0.1, 0.085, kit.pads);
      limb(
        pen,
        lens,
        add(foot, [0, 0.05, 0]),
        add(foot, add(times(front, 0.17), [0, 0.03, 0])),
        0.06,
        0.045,
        kit.top,
      );
    });

    const hand = place(pose[side].hand);
    const elbow = joint(
      shoulder[side],
      hand,
      UPPER_AND_LOWER_ARM,
      add([0, -1, 0], times(front, -0.5)),
    );
    part(mix3(elbow, hand, 0.5), () => {
      limb(pen, lens, elbow, hand, 0.05, 0.042, kit.skin);
      limb(pen, lens, shoulder[side], elbow, 0.082, 0.062, kit.shirt);
      if (kit.pads) limb(pen, lens, hand, hand, 0.075, 0.075, kit.pads);
    });
  }

  part(mix3(chest, hips, 0.4), () => {
    limb(pen, lens, hips, mix3(hips, chest, 0.35), 0.135, 0.15, kit.trousers);
    // the shirt is a rounded box from shoulder to shoulder to waist
    const corners = [
      shoulder.left,
      shoulder.right,
      mix3(hip.right, chest, 0.2),
      mix3(hip.left, chest, 0.2),
    ];
    const [first, ...rest] = corners.map((corner) => lens.see(corner));
    pen.fillStyle = pen.strokeStyle = kit.shirt;
    pen.lineJoin = 'round';
    pen.lineWidth = 0.17 * first!.scale;
    pen.beginPath();
    pen.moveTo(first!.x, first!.y);
    rest.forEach((corner) => pen.lineTo(corner.x, corner.y));
    pen.closePath();
    pen.stroke();
    pen.fill();
  });

  const head = place(pose.head);
  part(add(head, times(front, 0.02)), () => {
    limb(pen, lens, mix3(chest, head, 0.42), head, 0.062, 0.062, kit.skin);
    const { x, y, scale } = lens.see(head);
    const looksAway =
      lens.see(add(head, times(sideOn ? [0, 0, faces] : front, 0.1))).depth > lens.see(head).depth;
    pen.fillStyle = looksAway ? kit.top : kit.skin;
    pen.beginPath();
    pen.arc(x, y, 0.145 * scale, 0, Math.PI * 2);
    pen.fill();
    // cap or helmet: the top of the head, with a peak pointing where they look
    pen.fillStyle = kit.top;
    pen.beginPath();
    pen.arc(x, y, 0.16 * scale, Math.PI * 0.98, Math.PI * 2.02);
    pen.fill();
    if (kit.hat) {
      pen.beginPath();
      pen.ellipse(x, y - 0.02 * scale, 0.29 * scale, 0.055 * scale, 0, 0, Math.PI * 2);
      pen.fill();
    } else if (!looksAway) {
      const brim = add(head, [0, 0.02, 0]);
      const looks: Vec3 = sideOn ? [faces * 0.1, 0, faces * 0.2] : times(front, 0.2);
      limb(pen, lens, brim, add(brim, looks), 0.05, 0.03, kit.top);
    }
  });

  if (pose.bat) {
    const grip = mix3(place(pose.left.hand), place(pose.right.hand), 0.5);
    const toe = add(grip, [pose.bat[0] * faces, pose.bat[1], pose.bat[2] * faces]);
    part(mix3(grip, toe, 0.6), () => {
      limb(pen, lens, mix3(grip, toe, -0.12), mix3(grip, toe, 0.3), 0.022, 0.026, kit.top);
      limb(pen, lens, mix3(grip, toe, 0.34), toe, 0.062, 0.075, '#fff4d6');
    });
  }

  parts.sort((a, b) => b.depth - a.depth).forEach(({ draw }) => draw());
}
