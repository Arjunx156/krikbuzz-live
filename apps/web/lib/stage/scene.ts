import type { TeamColours } from '../teams';
import { add, Lens, mix3, type Camera, type Vec3 } from './camera';
import {
  BATTER_Z,
  CONTACT,
  PUSHED_IN,
  RUN_UP_MS,
  STUMPS_Z,
  ballAt,
  sceneTime,
  type Plan,
} from './delivery';
import { drawFocusLines, drawPaper, drawStar, drawUmpire, halftone, IMPACT_MS } from './effects';
import { clamp, easeOut, progress } from './ease';
import { drawPlayer, type Kit, type Player } from './figure';
import { blend, limb, tonesOf } from './light';
import { circle, fill, lensFor, type Moment, type Pen, type Picture } from './picture';
import {
  AT_EASE,
  batting,
  bowling,
  FIELDING,
  GATHER,
  mixPose,
  poseAt,
  RELEASE,
  running,
  STANCE,
} from './poses';
import { castShadows } from './shadow';

// --- in front of the score: pitch, players and ball ---------------------------------------------

const FIELD: readonly Vec3[] = [
  [-24, 0, 36],
  [-34, 0, 12],
  [-22, 0, -4],
  [15, 0, -8],
  [30, 0, 14],
  [22, 0, 38],
  [-46, 0, 34],
  [44, 0, 30],
  [-30, 0, 50],
];
const SKIN = ['#8d5532', '#a8693f', '#6f4026', '#bb8154', '#7d4a2c'];

/** A name always gets the same face and shirt number, so fans can learn to recognise a player. */
function looksOf(name: string): Pick<Kit, 'skin' | 'beard' | 'back'> {
  const seed = [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return {
    skin: SKIN[seed % SKIN.length]!,
    beard: seed % 7 > 2,
    back: { name: name.split(' ').at(-1)!, number: 1 + (seed % 98) },
  };
}

/** The side in the field: their own colour on top, their darkest below. */
export const fieldingKit = (team: TeamColours, name: string, more?: Partial<Kit>): Kit => ({
  shirt: team.field,
  trousers: blend(team.ink, team.field, 0.16),
  trim: team.on === team.ink ? team.ink : team.pop,
  night: team.ink,
  headgear: 'cap',
  headColour: team.ink,
  ...looksOf(name),
  ...more,
});

/** Batters stand on their own team's colour, so they wear the one that shows up on it. */
export const batterKit = (team: TeamColours, name: string, more?: Partial<Kit>): Kit => ({
  shirt: team.on,
  trousers: team.on === team.ink ? blend(team.on, team.field, 0.22) : team.sheet,
  trim: team.pop,
  night: team.ink,
  headgear: 'helmet',
  headColour: team.on === team.ink ? team.pop : team.ink,
  pads: team.sheet,
  ...looksOf(name),
  ...more,
});

type Actor = (at: Vec3, draw: () => void) => void;

export function drawFront(pen: Pen, picture: Picture, moment: Moment): void {
  const { width, height, batting: home, kits } = picture;
  const { plan, t, interval, cast } = moment;
  pen.clearRect(0, 0, width, height);
  const lens = lensFor(picture, moment);
  const scene = plan ? sceneTime(plan, t) : 0;
  const untilNext = t - interval;
  const bat = plan && hitsBat(plan) ? lens.see(ballAt(plan, CONTACT)) : null;

  if (bat && isBig(plan!) && t >= CONTACT && t < CONTACT + IMPACT_MS) {
    drawImpactFrame(pen, picture, plan!, t);
    return;
  }

  drawPitch(pen, lens, picture);
  drawPrint(pen, picture);
  if (plan && scene > CONTACT && untilNext < -RUN_UP_MS) drawPath(pen, lens, plan, scene, home);

  // far things first
  const actors: { z: number; draw: () => void }[] = [];
  const actor: Actor = (at, draw) => actors.push({ z: lens.see(at).depth, draw });
  const person = (player: Player) => {
    const { x, depth, scale } = lens.see(player.at);
    if (depth < 1 || x < -scale * 2 || x > width + scale * 2) return;
    // a fielder on the rope is a few pixels tall, and so is his shadow
    if (scale > 30) castShadows(pen, lens, player, home.ink);
    else fill(pen, lens, circle([player.at[0] + 0.5, 0.01, player.at[2]], 0.6, 8), home.stand);
    actor(player.at, () => drawPlayer(pen, lens, player));
  };

  FIELD.forEach((spot, i) => {
    const { at, moving } = fielderAt(spot, i, plan, scene);
    person({
      pose: moving ? running(scene / 55) : FIELDING,
      at,
      faces: at[2] > BATTER_Z ? -1 : 1,
      kit: fieldingKit(kits.bowling, `fielder ${i}`),
    });
  });
  person({
    pose: FIELDING,
    at: [-0.4, 0, 31.5],
    faces: -1,
    kit: fieldingKit(kits.bowling, 'keeper', { pads: kits.bowling.sheet }),
  });

  const brokenAt = untilNext < -RUN_UP_MS ? (plan?.bowledAt ?? null) : null;
  actor([0, 0, STUMPS_Z], () => drawStumps(pen, lens, STUMPS_Z, home, brokenAt, scene));
  actor([0, 0, 0], () => drawStumps(pen, lens, 0, home, null, 0));

  battersOf(moment, scene, kits.batting).forEach(person);

  // the bowler: follow-through of this ball, then in again for the next
  const waiting = untilNext > LATE_MS;
  const runningIn = untilNext > -RUN_UP_MS;
  if (runningIn || plan) {
    const runUp = waiting ? 0 : clamp(1 + untilNext / RUN_UP_MS);
    person({
      pose: waiting
        ? AT_EASE
        : runningIn
          ? runInPose(untilNext)
          : poseAt(bowling(plan!.mood), scene),
      at: runningIn ? [0.45, 0, -7.6 + 6.6 * Math.min(1, runUp / 0.72)] : [0.45, 0, -0.9],
      faces: 1,
      kit: fieldingKit(kits.bowling, cast.bowler, { headgear: 'hair' }),
    });
  }

  if (plan && ballIsVisible(plan, scene, t, interval)) {
    actor(ballAt(plan, scene), () => drawBall(pen, lens, plan, scene, home, picture.bowling));
  }
  actors.sort((a, b) => b.z - a.z).forEach(({ draw }) => draw());

  if (bat) {
    if (isBig(plan!)) drawFocusLines(pen, picture, bat, t, '#ffffff');
    drawStar(pen, bat, bat.scale * (isBig(plan!) ? 1.1 : 0.5), t, ['#ffffff', home.pop]);
  }
  if (!plan?.call) return;
  drawUmpire(pen, picture, plan, t);
  if (plan.call === 'six' || plan.call === 'out') drawPaper(pen, picture, t - plan.callAt);
}

const isBig = ({ ball, call }: Plan) => ball.runsBat >= 4 || call === 'out';

/** A few frames of nothing but the blow: the camera jumps in on a cut-out of the batter. */
function drawImpactFrame(pen: Pen, picture: Picture, plan: Plan, t: number): void {
  const { width, height, batting: home } = picture;
  const camera: Camera = { from: PUSHED_IN.from, at: [-0.5, 0.95, BATTER_Z], zoom: 17 };
  const lens = new Lens(camera, { x: width / 2, y: height * 0.55 }, height);
  const bat = lens.see(ballAt(plan, CONTACT));
  pen.fillStyle = home.pop;
  pen.fillRect(0, 0, width, height);
  drawFocusLines(pen, picture, bat, t, blend(home.pop, '#ffffff', 0.5));
  drawStar(pen, bat, bat.scale * 1.15, t, ['#ffffff']);
  const flat = home.ink;
  drawPlayer(pen, lens, {
    pose: poseAt(batting(plan.stroke, CONTACT, false), CONTACT),
    at: [-0.42, 0, BATTER_Z],
    faces: -1,
    sideOn: true,
    kit: {
      shirt: flat,
      trousers: flat,
      trim: flat,
      night: flat,
      skin: flat,
      headgear: 'helmet',
      headColour: flat,
      pads: flat,
    },
  });
}

let print: { key: string; canvas: HTMLCanvasElement } | null = null;

/** The printed shading over the ground. It only changes with the size or the colours. */
function drawPrint(pen: Pen, { width, height, batting: home }: Picture): void {
  const density = pen.getTransform().a;
  const key = [width, height, density, home.ink].join();
  if (print?.key !== key) print = { key, canvas: halftone(width, height, density, home) };
  pen.drawImage(print.canvas, 0, 0, width, height);
}

const hitsBat = (plan: Plan) => !['miss', 'leave'].includes(plan.stroke);
const ballIsVisible = (plan: Plan, scene: number, t: number, interval: number) =>
  t < interval - RUN_UP_MS && (plan.call !== 'six' || scene < CONTACT + plan.travel);

/** A ball this late is not coming soon, so the bowler walks back to his mark. */
export const LATE_MS = 700;

/** Running, then the jump, then the arm comes over. If the ball is late, he waits in the air. */
export function runInPose(untilNext: number) {
  if (untilNext < -300) return running((untilNext + RUN_UP_MS) / 58);
  if (untilNext < 0) return poseAt(bowling('steady'), untilNext);
  return mixPose(RELEASE, GATHER, clamp(untilNext / 200));
}

function fielderAt(home: Vec3, i: number, plan: Plan | null, scene: number) {
  const chased = plan && hitsBat(plan) && plan.call !== 'six';
  if (!chased || scene < CONTACT + 60) return { at: home, moving: false };
  const nearest = FIELD.reduce((best, spot, j) => {
    const gap = (s: Vec3) => Math.hypot(s[0] - plan.lands[0], s[2] - plan.lands[2]);
    return gap(spot) < gap(FIELD[best]!) ? j : best;
  }, 0);
  if (i !== nearest) return { at: home, moving: false };
  const target: Vec3 = [plan.lands[0], 0, plan.lands[2]];
  const k = easeOut(progress(scene, CONTACT + 60, CONTACT + plan.travel + 60));
  // a four beats the fielder to the rope
  return { at: mix3(home, target, plan.call === 'four' ? k * 0.72 : k), moving: k > 0 && k < 1 };
}

const rectangle = (half: number, from: number, to: number, middle = 0): Vec3[] => [
  [middle - half, 0, from],
  [middle + half, 0, from],
  [middle + half, 0, to],
  [middle - half, 0, to],
];

function drawPitch(pen: Pen, lens: Lens, { batting: home }: Picture): void {
  const clay = blend(home.sheet, home.shade, 0.3);
  const worn = blend(clay, home.ink, 0.1);
  fill(pen, lens, rectangle(1.75, -2.2, 22.3), blend(home.shade, home.ink, 0.12));
  fill(pen, lens, rectangle(1.55, -2, 22.1), clay);
  // rolled lighter down the middle, and scuffed where bowlers land and the ball pitches
  fill(pen, lens, rectangle(0.62, 1.4, STUMPS_Z - 1.4), blend(clay, '#ffffff', 0.18));
  for (const [x, z, radius] of [
    [0.7, 0.4, 0.55],
    [-0.75, 19.8, 0.5],
    [-0.2, 13.6, 0.42],
    [0.35, 14.9, 0.3],
  ] as const) {
    fill(pen, lens, circle([x, 0, z], radius, 12), worn);
  }
  const line = (shape: Vec3[]) => fill(pen, lens, shape, '#ffffff');
  for (const [stumps, way] of [
    [0, 1],
    [STUMPS_Z, -1],
  ] as const) {
    line(rectangle(1.32, stumps - 0.05, stumps + 0.05));
    line(rectangle(1.83, stumps + way * 1.22 - 0.06, stumps + way * 1.22 + 0.06));
    for (const side of [-1, 1]) {
      line(rectangle(0.04, stumps - way * 1.2, stumps + way * 1.22, side * 1.32));
    }
  }
}

function drawStumps(
  pen: Pen,
  lens: Lens,
  z: number,
  colours: TeamColours,
  brokenAt: number | null,
  scene: number,
): void {
  const since = brokenAt === null ? -1 : (scene - brokenAt) / 1000;
  const flying = since > 0;
  const line = (a: Vec3, b: Vec3, thick: number, colour: string) => {
    if (lens.see(a).depth < 1) return;
    limb(pen, lens, a, b, thick / 2, thick / 2, tonesOf(colour, colours.ink));
  };
  [-0.12, 0, 0.12].forEach((x, i) => {
    if (!flying) return line([x, 0, z], [x, 0.72, z], 0.055, colours.on);
    // each stump tumbles: thrown back and up, spinning, pulled down by gravity
    const spin = since * (9 + i * 3) * (i === 1 ? -1 : 1);
    const height = Math.max(0.05, 0.36 + (3.2 + i) * since - 4.9 * since ** 2);
    const middle: Vec3 = [x + (i - 1) * 2.2 * since, height, z + (2.4 + i * 0.7) * since];
    const half: Vec3 = [Math.sin(spin) * 0.36, Math.cos(spin) * 0.36, 0];
    line(
      [middle[0] - half[0], middle[1] - half[1], middle[2]],
      add(middle, half),
      0.055,
      colours.on,
    );
  });
  [-0.06, 0.06].forEach((x, i) => {
    const lift = flying ? 0.76 + (5.2 + i) * since - 4.9 * since ** 2 : 0.75;
    const drift = flying ? (i ? 1.9 : -1.6) * since : 0;
    const spin = flying ? since * 16 : 0;
    const reach: Vec3 = [Math.cos(spin) * 0.055, Math.sin(spin) * 0.055, 0];
    const at: Vec3 = [x + drift, Math.max(0.05, lift), z + (flying ? 1.4 * since : 0)];
    line(add(at, reach), [at[0] - reach[0], at[1] - reach[1], at[2]], 0.05, colours.pop);
  });
}

function battersOf(
  { plan, t, interval, cast }: Moment,
  scene: number,
  home: TeamColours,
): [striker: Player, partner: Player] {
  // running between the wickets: one trip per run, both ways
  const total = plan && !plan.ball.wicket && plan.call !== 'wide' ? runsRun(plan) : 0;
  const start = CONTACT + 130;
  const each = 380;
  const trips = total > 0 ? clamp((scene - start) / each, 0, total) : 0;
  const isRunning = trips > 0 && trips < total && t < interval - RUN_UP_MS;
  const settled = t > interval - RUN_UP_MS;
  const along = settled ? 0 : 1 - Math.abs((trips % 2) - 1);
  const turned = Math.floor(trips) % 2 === 1;
  const crossing = isRunning || along > 0;

  const stroke =
    settled || !plan
      ? STANCE
      : poseAt(batting(plan.stroke, CONTACT, plan.ball.wicket !== null), scene);
  return [
    {
      pose: crossing ? running(scene / 48, true) : stroke,
      at: crossing ? [-0.9, 0, BATTER_Z + (1.4 - BATTER_Z) * along] : [-0.42, 0, BATTER_Z],
      faces: isRunning && turned ? 1 : -1,
      sideOn: !crossing,
      kit: batterKit(home, cast.batter),
    },
    {
      pose: isRunning ? running(scene / 48 + 2, true) : { ...running(0.9), bat: [0.1, -0.78, 0.1] },
      at: [1.5, 0, 1.4 + (BATTER_Z - 1.4) * along],
      faces: isRunning && turned ? -1 : 1,
      kit: batterKit(home, cast.nonStriker),
    },
  ];
}

/** Nobody runs a four or a six. */
function runsRun({ ball }: Plan): number {
  if (ball.runsBat >= 4) return 0;
  const extras = ball.extra && ball.extra.type !== 'noball' ? ball.extra.runs : 0;
  return Math.min(3, ball.runsBat + extras);
}

const TRAIL = 12;

/** Where the ball has just been, as one tapering streak. The eye reads it as speed. */
function drawSmear(pen: Pen, lens: Lens, plan: Plan, scene: number, home: TeamColours): void {
  const spots = Array.from({ length: TRAIL }, (_, i) => scene - i * 10)
    .filter((then) => then > 0)
    .map((then) => lens.see(ballAt(plan, then)))
    .filter(({ depth }) => depth > 1);
  if (spots.length < 3) return;
  const edge = (side: 1 | -1) =>
    spots.map((spot, i) => {
      const from = spots[Math.max(0, i - 1)]!;
      const to = spots[Math.min(spots.length - 1, i + 1)]!;
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const half = radiusOf(spot.scale) * 0.8 * (1 - i / (spots.length - 1)) * side;
      return [
        spot.x + ((to.y - from.y) / length) * half,
        spot.y - ((to.x - from.x) / length) * half,
      ] as const;
    });
  pen.globalAlpha = 0.45;
  pen.fillStyle = home.on;
  pen.beginPath();
  [...edge(1), ...edge(-1).reverse()].forEach(([x, y], i) =>
    i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y),
  );
  pen.fill();
  pen.globalAlpha = 1;
}

function drawBall(
  pen: Pen,
  lens: Lens,
  plan: Plan,
  scene: number,
  home: TeamColours,
  away: TeamColours,
): void {
  const at = ballAt(plan, scene);
  drawSmear(pen, lens, plan, scene, home);

  const ground = lens.see([at[0], 0.01, at[2]]);
  pen.fillStyle = home.ink;
  pen.globalAlpha = 0.25;
  pen.beginPath();
  pen.ellipse(
    ground.x,
    ground.y,
    radiusOf(ground.scale),
    radiusOf(ground.scale) * 0.4,
    0,
    0,
    Math.PI * 2,
  );
  pen.fill();
  pen.globalAlpha = 1;

  const { x, y, scale } = lens.see(at);
  const radius = radiusOf(scale);
  pen.fillStyle = home.pop === away.field ? home.on : home.pop;
  pen.beginPath();
  pen.arc(x, y, radius, 0, Math.PI * 2);
  pen.fill();
  // the seam, turning as it flies
  pen.strokeStyle = home.sheet;
  pen.lineWidth = Math.max(1, radius * 0.18);
  pen.beginPath();
  pen.ellipse(
    x,
    y,
    radius * 0.92,
    radius * 0.92 * Math.abs(Math.sin(scene / 70)),
    0.6,
    0,
    Math.PI * 2,
  );
  pen.stroke();
}

/** Much bigger than life, or nobody would see it on a phone. */
const radiusOf = (scale: number) => Math.max(4.5, scale * 0.085);

/** The line the shot draws across the field: the wagon wheel, as it happens. */
function drawPath(pen: Pen, lens: Lens, plan: Plan, scene: number, home: TeamColours): void {
  if (!hitsBat(plan) || (plan.ball.runsBat === 0 && !plan.ball.wicket)) return;
  pen.strokeStyle = home.on;
  pen.lineCap = 'round';
  const steps = 26;
  const end = progress(scene, CONTACT, CONTACT + plan.travel);
  for (let i = 0; i < steps; i++) {
    const at = (k: number) => {
      const [x, , z] = ballAt(plan, CONTACT + plan.travel * end * k);
      return lens.see([x, 0.02, z]);
    };
    const p = at(i / steps);
    const q = at((i + 1) / steps);
    if (p.depth < 1 || q.depth < 1) continue;
    pen.lineWidth = clamp(q.scale * 0.22, 2, 10);
    pen.beginPath();
    pen.moveTo(p.x, p.y);
    pen.lineTo(q.x, q.y);
    pen.stroke();
  }
}
