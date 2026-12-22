import { add, mix3, times, type Lens, type Spot, type Vec3 } from './camera';
import { limb, solid, tonesOf } from './light';
import type { Fingers } from './poses';
import { skeletonOf, type Skeleton, type Stance } from './skeleton';

export interface Kit {
  shirt: string;
  trousers: string;
  /** Piping, cuffs, the number on the back and the sticker on the bat. */
  trim: string;
  /** The darkest colour of the world: shadows, shoes and hair lean towards it. */
  night: string;
  skin: string;
  headgear: 'hair' | 'cap' | 'helmet' | 'hat';
  headColour: string;
  beard?: boolean;
  /** Batters and keepers only. */
  pads?: string;
  /** Surname and number on the back. */
  back?: { name: string; number: number };
}

export interface Player extends Stance {
  kit: Kit;
}

type Pen = CanvasRenderingContext2D;

/** Pixels to the metre. Below this a player is too small for a face, ribs or a number. */
const CLOSE = 70;
const WILLOW = '#f3dca8';
const HAIR = '#1d1412';

export function drawPlayer(pen: Pen, lens: Lens, player: Player): void {
  const { kit } = player;
  const bones = skeletonOf(player);
  // farthest first, so nearer limbs cover the ones behind
  const parts: { depth: number; draw: () => void }[] = [];
  const part = (where: Vec3, draw: () => void) =>
    parts.push({ depth: lens.see(where).depth, draw });

  for (const side of ['left', 'right'] as const) {
    const { hip, knee, shoulder, elbow, hand } = bones[side];
    const { fingers } = player.pose[side];
    part(mix3(hip, knee, 0.7), () => drawLeg(pen, lens, bones, side, kit));
    // gloves hold the bat, so they go on top of it
    part(add(mix3(elbow, hand, 0.5), times(bones.looks, 0.05)), () =>
      drawArm(pen, lens, { shoulder, elbow, hand, fingers }, kit),
    );
  }
  part(mix3(bones.chest, bones.hips, 0.4), () => {
    const seat = tonesOf(kit.trousers, kit.night);
    limb(pen, lens, bones.left.hip, bones.right.hip, 0.135, 0.135, seat);
    drawShirt(pen, lens, bones, kit);
  });
  part(add(bones.head, times(bones.looks, 0.02)), () => drawHead(pen, lens, bones, kit));
  if (bones.bat) {
    const { grip, toe } = bones.bat;
    part(mix3(grip, toe, 0.6), () => drawBat(pen, lens, grip, toe, kit));
  }
  parts.sort((a, b) => b.depth - a.depth).forEach(({ draw }) => draw());
}

/** Moves the pen to a spot, turns it, and makes one unit one metre. */
function inMetres(pen: Pen, { x, y, scale }: Spot, turned: number, draw: () => void): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turned);
  pen.scale(scale, scale);
  draw();
  pen.restore();
}

function drawLeg(pen: Pen, lens: Lens, bones: Skeleton, side: 'left' | 'right', kit: Kit): void {
  const { hip, knee, ankle, toe } = bones[side];
  const trousers = tonesOf(kit.trousers, kit.night);
  const heel = add(ankle, [0, -0.03, 0]);
  limb(
    pen,
    lens,
    add(heel, [0, -0.03, 0]),
    add(toe, [0, -0.02, 0]),
    0.05,
    0.036,
    tonesOf('#ffffff', kit.night),
  );
  limb(pen, lens, heel, toe, 0.062, 0.042, tonesOf(kit.headColour, kit.night));
  limb(pen, lens, knee, ankle, 0.088, 0.062, trousers);
  limb(pen, lens, hip, knee, 0.126, 0.09, trousers);
  if (kit.pads) drawPad(pen, lens, mix3(hip, knee, 0.74), add(ankle, [0, -0.02, 0]), kit);
}

function drawPad(pen: Pen, lens: Lens, top: Vec3, foot: Vec3, kit: Kit): void {
  const tones = tonesOf(kit.pads!, kit.night);
  limb(pen, lens, top, foot, 0.112, 0.09, tones);
  const p = lens.see(top);
  if (p.scale < CLOSE) return;
  const q = lens.see(foot);
  const length = Math.hypot(q.x - p.x, q.y - p.y) / p.scale;
  inMetres(pen, p, Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2, () => {
    pen.strokeStyle = tones.shade;
    pen.lineWidth = 0.014;
    pen.lineCap = 'round';
    pen.beginPath();
    // the canes down the shin, under the padded roll over the knee
    [-0.045, 0, 0.045].forEach((x) => {
      pen.moveTo(x, length * 0.4);
      pen.lineTo(x * 0.85, length * 0.98);
    });
    [0.16, 0.32].forEach((share) => {
      pen.moveTo(-0.1, length * share);
      pen.quadraticCurveTo(0, length * share + 0.035, 0.1, length * share);
    });
    pen.stroke();
  });
}

interface ArmBones {
  shoulder: Vec3;
  elbow: Vec3;
  hand: Vec3;
  fingers?: Fingers;
}

function drawArm(
  pen: Pen,
  lens: Lens,
  { shoulder, elbow, hand, fingers }: ArmBones,
  kit: Kit,
): void {
  const skin = tonesOf(kit.skin, kit.night);
  const shirt = tonesOf(kit.shirt, kit.night);
  const upper = (k: number) => mix3(shoulder, elbow, k);
  const lower = (k: number) => mix3(elbow, hand, k);
  limb(pen, lens, lower(0.3), lower(0.92), 0.053, 0.034, skin);
  limb(pen, lens, upper(0.5), lower(0.3), 0.058, 0.053, skin);
  limb(pen, lens, upper(0.6), upper(0.86), 0.071, 0.07, tonesOf(kit.trim, kit.night));
  limb(pen, lens, upper(0.2), upper(0.74), 0.086, 0.072, shirt);
  limb(pen, lens, upper(0), upper(0.25), 0.09, 0.087, shirt);
  if (!kit.pads) return drawHand(pen, lens, lower(0.9), hand, kit, fingers);

  limb(pen, lens, lower(0.8), lower(0.92), 0.058, 0.066, tonesOf(kit.trim, kit.night));
  limb(pen, lens, lower(0.94), lower(1.18), 0.07, 0.058, tonesOf(kit.pads, kit.night));
}

/** A fist from far away, and a real hand up close, because the umpire talks with his. */
function drawHand(
  pen: Pen,
  lens: Lens,
  wrist: Vec3,
  hand: Vec3,
  kit: Kit,
  fingers: Fingers = 'fist',
): void {
  const p = lens.see(wrist);
  const q = lens.see(hand);
  const tones = tonesOf(kit.skin, kit.night);
  if (p.scale < CLOSE || fingers === 'fist') {
    const past = mix3(wrist, hand, 1.5);
    return limb(pen, lens, wrist, past, 0.036, 0.046, tones);
  }
  inMetres(pen, p, Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2, () => {
    pen.lineCap = 'round';
    pen.lineWidth = 0.025;
    // from the little finger to the first: how far out each one reaches
    const reach = fingers === 'point' ? [0.1, 0.1, 0.1, 0.2] : [0.15, 0.175, 0.185, 0.172];
    reach.forEach((tip, i) => {
      const x = -0.036 + i * 0.024;
      pen.strokeStyle = i < 3 ? tones.shade : tones.base;
      pen.beginPath();
      pen.moveTo(x, -0.06);
      pen.lineTo(x * 1.35, -tip);
      pen.stroke();
      if (i === 3) return;
      pen.strokeStyle = tones.base;
      pen.lineWidth = 0.02;
      pen.stroke();
      pen.lineWidth = 0.025;
    });
    pen.strokeStyle = tones.base;
    pen.beginPath();
    pen.moveTo(0.03, -0.03);
    pen.lineTo(fingers === 'point' ? 0.03 : 0.082, -0.085);
    pen.stroke();
    solid(pen, () => pen.roundRect(-0.049, -0.105, 0.1, 0.125, 0.034), kit.skin, kit.night, 0.01);
  });
}

/** Drawn flat in the plane of the picture, as wide as the shoulders look from here. */
function drawShirt(pen: Pen, lens: Lens, bones: Skeleton, kit: Kit): void {
  const hips = lens.see(bones.hips);
  const chest = lens.see(bones.chest);
  const turned = Math.atan2(chest.x - hips.x, hips.y - chest.y);
  const long = Math.max(0.2, Math.hypot(chest.x - hips.x, chest.y - hips.y) / hips.scale);
  const spread = (a: Vec3, b: Vec3) => {
    const p = lens.see(a);
    const q = lens.see(b);
    return (
      Math.abs((q.x - p.x) * Math.cos(turned) + (q.y - p.y) * Math.sin(turned)) / 2 / hips.scale
    );
  };
  const wide = Math.max(0.165, spread(bones.left.shoulder, bones.right.shoulder) + 0.055);
  const waist = Math.max(0.14, spread(bones.left.hip, bones.right.hip) + 0.062);
  const top = -long - 0.085;

  // shoes to neck is up, so y runs from the hips (0) to the chest (-long)
  const outline = () => {
    pen.moveTo(-waist, 0.13);
    pen.quadraticCurveTo(-waist * 0.94, -long * 0.3, -wide, -long + 0.1);
    pen.quadraticCurveTo(-wide * 1.02, top + 0.02, -wide * 0.66, top);
    pen.lineTo(-0.07, top - 0.045);
    pen.lineTo(0.07, top - 0.045);
    pen.lineTo(wide * 0.66, top);
    pen.quadraticCurveTo(wide * 1.02, top + 0.02, wide, -long + 0.1);
    pen.quadraticCurveTo(waist * 0.94, -long * 0.3, waist, 0.13);
    pen.quadraticCurveTo(0, 0.18, -waist, 0.13);
  };
  const away = lens.see(add(bones.chest, times(bones.front, 0.1))).depth > chest.depth + 0.05;

  inMetres(pen, hips, turned, () => {
    if (hips.scale < CLOSE) {
      pen.fillStyle = kit.shirt;
      pen.beginPath();
      outline();
      pen.fill();
      return;
    }
    solid(
      pen,
      outline,
      () => {
        pen.fillStyle = kit.shirt;
        pen.fill();
        pen.fillStyle = kit.trim;
        // piping under both arms
        for (const side of [-1, 1]) {
          pen.beginPath();
          pen.moveTo(side * wide * 1.1, -long * 0.95);
          pen.quadraticCurveTo(side * wide * 0.62, -long * 0.5, side * waist * 0.8, 0.2);
          pen.lineTo(side * wide * 1.2, 0.2);
          pen.fill();
        }
        if (away && kit.back) drawBack(pen, kit, top, long);
        else drawSash(pen, kit, top, wide);
      },
      kit.night,
      0.02,
      turned,
    );
  });
}

/** The stroke from "142/3" across the chest. */
function drawSash(pen: Pen, { trim }: Kit, top: number, wide: number): void {
  pen.fillStyle = trim;
  pen.beginPath();
  pen.moveTo(wide * 0.5, top - 0.1);
  pen.lineTo(wide * 0.92, top - 0.1);
  pen.lineTo(-wide * 0.1, 0.2);
  pen.lineTo(-wide * 0.52, 0.2);
  pen.fill();
}

let family = '';
/** Canvas text needs the real name of the font, which the build puts in a CSS variable. */
export function bigFont(px: number): string {
  family ||= getComputedStyle(document.documentElement).getPropertyValue('--font-anybody');
  return `900 ${px}px ${family || 'sans-serif'}`;
}

function drawBack(pen: Pen, { back, trim }: Kit, top: number, long: number): void {
  pen.save();
  pen.fillStyle = trim;
  pen.textAlign = 'center';
  // fonts smaller than a pixel don't work, so write big and scale down
  pen.scale(0.01, 0.01);
  pen.font = bigFont(5.4);
  pen.fillText(back!.name.toUpperCase(), 0, (top + 0.09) * 100, 25);
  pen.font = bigFont(25);
  pen.fillText(String(back!.number), 0, (top + 0.09 + Math.min(0.21, long * 0.46)) * 100, 27);
  pen.restore();
}

function drawBat(pen: Pen, lens: Lens, grip: Vec3, toe: Vec3, kit: Kit): void {
  const p = lens.see(grip);
  const q = lens.see(toe);
  const length = Math.hypot(q.x - p.x, q.y - p.y) / p.scale;
  const turned = Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2;
  const at = (k: number) => mix3(grip, toe, k);
  limb(pen, lens, at(-0.18), at(0.34), 0.021, 0.021, tonesOf(kit.trim, kit.night));

  const half = 0.062;
  const blade = () => {
    pen.moveTo(-0.022, length * 0.28);
    pen.quadraticCurveTo(-half, length * 0.3, -half, length * 0.4);
    pen.lineTo(-half, length - 0.03);
    pen.quadraticCurveTo(0, length + 0.03, half, length - 0.03);
    pen.lineTo(half, length * 0.4);
    pen.quadraticCurveTo(half, length * 0.3, 0.022, length * 0.28);
  };
  inMetres(pen, p, turned, () => {
    solid(
      pen,
      blade,
      () => {
        pen.fillStyle = WILLOW;
        pen.fill();
        // the maker's sticker, cut at the same angle as everything else
        pen.fillStyle = kit.trim;
        pen.beginPath();
        pen.moveTo(-half, length * 0.4);
        pen.lineTo(half, length * 0.37);
        pen.lineTo(half, length * 0.55);
        pen.lineTo(-half, length * 0.58);
        pen.fill();
      },
      kit.night,
      0.014,
      turned,
    );
  });
}

function drawHead(pen: Pen, lens: Lens, bones: Skeleton, kit: Kit): void {
  const { chest, head, looks } = bones;
  const spot = lens.see(head);
  const neck = lens.see(chest);
  const ahead = lens.see(add(head, times(looks, 0.1)));
  /** -1 looks left in the picture, 1 looks right, 0 looks at us or away from us. */
  const yaw = (ahead.x - spot.x) / (0.1 * spot.scale);
  const away = ahead.depth > spot.depth + 0.05;
  const tilt = Math.atan2(spot.x - neck.x, neck.y - spot.y) * 0.6;
  limb(
    pen,
    lens,
    mix3(chest, head, 0.3),
    mix3(chest, head, 0.86),
    0.07,
    0.062,
    tonesOf(kit.skin, kit.night),
  );

  inMetres(pen, spot, tilt, () => {
    const close = spot.scale > CLOSE;
    const shape = (path: () => void, colour: string, edge = 0.016) => {
      if (close) return solid(pen, path, colour, kit.night, edge, tilt);
      pen.fillStyle = colour;
      pen.beginPath();
      path();
      pen.fill();
    };
    if (!away) drawFace(pen, kit, yaw, shape);
    drawHeadgear(pen, kit, yaw, away, shape);
  });
}

type Shape = (path: () => void, colour: string, edge?: number) => void;

/** From here on, 0 is the middle of the head, one unit is a metre and y points down. */
function drawFace(pen: Pen, kit: Kit, yaw: number, shape: Shape): void {
  const turn = yaw * 0.045;
  const skull = () => {
    pen.moveTo(-0.108, -0.06);
    pen.quadraticCurveTo(-0.112, 0.06, -0.05 + turn, 0.142);
    pen.quadraticCurveTo(turn, 0.166, 0.05 + turn, 0.142);
    pen.quadraticCurveTo(0.112, 0.06, 0.108, -0.06);
    pen.quadraticCurveTo(0.1, -0.16, 0, -0.16);
    pen.quadraticCurveTo(-0.1, -0.16, -0.108, -0.06);
  };
  shape(() => {
    skull();
    if (Math.abs(yaw) < 0.4) return;
    // the nose only sticks out when we see it from the side
    const way = Math.sign(yaw);
    pen.moveTo(way * 0.1, -0.03);
    pen.lineTo(way * 0.146, 0.034);
    pen.lineTo(way * 0.1, 0.05);
  }, kit.skin);

  pen.fillStyle = HAIR;
  if (kit.beard) {
    pen.beginPath();
    pen.moveTo(-0.106, 0.02);
    pen.quadraticCurveTo(-0.1, 0.09, -0.05 + turn, 0.146);
    pen.quadraticCurveTo(turn, 0.176, 0.05 + turn, 0.146);
    pen.quadraticCurveTo(0.1, 0.09, 0.106, 0.02);
    pen.quadraticCurveTo(0.07, 0.07, turn + 0.045, 0.062);
    pen.lineTo(turn - 0.045, 0.062);
    pen.quadraticCurveTo(-0.07, 0.07, -0.106, 0.02);
    pen.fill();
  }
  // eyes and brows, sliding round the head as it turns
  const eye = (x: number) => {
    const seen = x + yaw * 0.075;
    if (Math.abs(seen) > 0.1) return;
    pen.fillRect(seen - 0.024, -0.034, 0.048, 0.013);
    pen.beginPath();
    pen.ellipse(seen, 0, 0.011, 0.013, 0, 0, Math.PI * 2);
    pen.fill();
  };
  eye(-0.044);
  eye(0.044);
}

function drawHeadgear(pen: Pen, kit: Kit, yaw: number, away: boolean, shape: Shape): void {
  const { headgear, headColour, trim } = kit;
  const way = Math.sign(yaw) || 1;
  const sideways = Math.abs(yaw) > 0.4;
  /** The top of a head down to `low`, with room for what is worn on it. */
  const dome = (radius: number, low: number) => () => {
    pen.moveTo(-radius, low);
    pen.bezierCurveTo(-radius * 1.04, -radius * 1.36, radius * 1.04, -radius * 1.36, radius, low);
    pen.quadraticCurveTo(0, low + 0.02, -radius, low);
  };

  switch (headgear) {
    case 'hair':
      if (away) {
        // ears either side of the hair, then the hairline down the neck
        shape(() => {
          pen.ellipse(-0.118, 0.02, 0.024, 0.036, 0, 0, Math.PI * 2);
          pen.ellipse(0.118, 0.02, 0.024, 0.036, 0, 0, Math.PI * 2);
        }, kit.skin);
        shape(() => {
          pen.moveTo(-0.118, 0);
          pen.bezierCurveTo(-0.13, -0.22, 0.13, -0.22, 0.118, 0);
          pen.quadraticCurveTo(0.112, 0.1, 0.06, 0.125);
          pen.lineTo(-0.06, 0.125);
          pen.quadraticCurveTo(-0.112, 0.1, -0.118, 0);
        }, HAIR);
        return;
      }
      shape(() => {
        if (!sideways) {
          pen.moveTo(-0.114, -0.02);
          pen.bezierCurveTo(-0.15, -0.225, 0.15, -0.225, 0.114, -0.02);
          pen.quadraticCurveTo(0.1, -0.075, 0.07, -0.086);
          pen.quadraticCurveTo(0, -0.105, -0.07, -0.086);
          pen.quadraticCurveTo(-0.1, -0.075, -0.114, -0.02);
          return;
        }
        // from the side: forehead, over the top, down the back of the head, and round the ear
        pen.moveTo(way * 0.112, -0.066);
        pen.bezierCurveTo(way * 0.13, -0.2, -way * 0.12, -0.21, -way * 0.13, -0.05);
        pen.quadraticCurveTo(-way * 0.13, 0.04, -way * 0.095, 0.09);
        pen.lineTo(-way * 0.05, 0.05);
        pen.lineTo(-way * 0.03, -0.055);
      }, HAIR);
      return;

    case 'cap':
      shape(dome(0.128, away ? 0.02 : -0.045), headColour);
      if (away) return;
      shape(() => {
        if (sideways) {
          pen.moveTo(way * 0.02, -0.062);
          pen.quadraticCurveTo(way * 0.16, -0.088, way * 0.24, -0.032);
          pen.quadraticCurveTo(way * 0.13, -0.034, way * 0.02, -0.03);
        } else pen.ellipse(yaw * 0.06, -0.042, 0.115, 0.03, 0, 0, Math.PI * 2);
      }, trim);
      return;

    case 'hat':
      shape(() => pen.ellipse(0, -0.082, 0.26, 0.05, 0, 0, Math.PI * 2), headColour, 0.012);
      shape(() => {
        pen.moveTo(-0.134, -0.1);
        pen.quadraticCurveTo(-0.13, -0.25, 0, -0.24);
        pen.quadraticCurveTo(0.13, -0.25, 0.134, -0.1);
        pen.quadraticCurveTo(0, -0.06, -0.134, -0.1);
      }, headColour);
      pen.strokeStyle = trim;
      pen.lineWidth = 0.034;
      pen.lineCap = 'butt';
      pen.beginPath();
      pen.moveTo(-0.133, -0.118);
      pen.quadraticCurveTo(0, -0.078, 0.133, -0.118);
      pen.stroke();
      return;

    case 'helmet':
      drawHelmet(pen, kit, away ? 0 : yaw, away, shape);
  }
}

function drawHelmet(pen: Pen, kit: Kit, yaw: number, away: boolean, shape: Shape): void {
  const { headColour, trim } = kit;
  const way = Math.sign(yaw) || 1;
  const sideways = Math.abs(yaw) > 0.4;
  if (!away) {
    // the grille: bars from ear to ear, in front of the face
    pen.strokeStyle = trim;
    pen.lineWidth = 0.013;
    pen.lineCap = 'round';
    pen.beginPath();
    for (const y of [0.018, 0.062, 0.106]) {
      const wide = 0.15 - y * 0.35;
      pen.moveTo(sideways ? -way * 0.02 : -wide, y - 0.012);
      pen.quadraticCurveTo(yaw * 0.12, y + 0.03, way * (sideways ? 0.175 : wide), y - 0.004);
    }
    pen.moveTo(yaw * 0.13, 0);
    pen.lineTo(yaw * 0.12, 0.12);
    pen.stroke();
  }
  shape(() => {
    pen.moveTo(way * 0.15, -0.03);
    pen.bezierCurveTo(way * 0.16, -0.235, -way * 0.16, -0.235, -way * 0.15, -0.02);
    if (away) {
      pen.quadraticCurveTo(-way * 0.15, 0.09, -way * 0.09, 0.11);
      pen.lineTo(way * 0.09, 0.11);
      pen.quadraticCurveTo(way * 0.15, 0.09, way * 0.15, -0.03);
    } else if (sideways) {
      // from the side it covers the neck and the ear
      pen.quadraticCurveTo(-way * 0.155, 0.05, -way * 0.13, 0.085);
      pen.lineTo(-way * 0.03, 0.09);
      pen.quadraticCurveTo(way * 0.02, 0.03, way * 0.02, -0.03);
      pen.lineTo(way * 0.15, -0.03);
    } else pen.quadraticCurveTo(0, -0.05, way * 0.15, -0.03);
  }, headColour);
  if (away) return;
  // the peak
  shape(() => {
    if (sideways) {
      pen.moveTo(way * 0.03, -0.07);
      pen.quadraticCurveTo(way * 0.16, -0.085, way * 0.23, -0.03);
      pen.quadraticCurveTo(way * 0.13, -0.026, way * 0.02, -0.026);
    } else pen.ellipse(yaw * 0.06, -0.034, 0.145, 0.034, 0, 0, Math.PI * 2);
  }, trim);
}
