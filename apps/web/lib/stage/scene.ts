import type { TeamColours } from '../teams';
import { add, Lens, mix3, type Vec3 } from './camera';
import {
  BATTER_Z,
  CENTRE,
  CONTACT,
  ROPE,
  RUN_UP_MS,
  STUMPS_Z,
  ballAt,
  cameraAt,
  sceneTime,
  type Plan,
} from './delivery';
import { clamp, easeIn, easeOut, noise, overshoot, progress } from './ease';
import { drawPlayer, type Kit } from './figure';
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
  signalOf,
  STANCE,
} from './poses';

export interface Moment {
  /** The delivery on screen, or null before the first one arrives. */
  plan: Plan | null;
  /** Milliseconds since it left the hand. */
  t: number;
  /** Expected gap between deliveries. */
  interval: number;
  /** Fans connected right now. One lit dot in the crowd each. */
  fans: number;
}

export interface Picture {
  width: number;
  height: number;
  /** Where the camera aims, as a share of the picture. */
  aim: { x: number; y: number };
  batting: TeamColours;
  bowling: TeamColours;
}

type Pen = CanvasRenderingContext2D;

const RING = 96;
const circle = (centre: Vec3, radius: number, points = RING): Vec3[] =>
  Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2;
    return [centre[0] + Math.sin(angle) * radius, centre[1], centre[2] + Math.cos(angle) * radius];
  });

function fill(pen: Pen, lens: Lens, shape: readonly Vec3[], colour: string): void {
  const [first, ...rest] = lens.outline(shape);
  if (!first) return;
  pen.fillStyle = colour;
  pen.beginPath();
  pen.moveTo(first.x, first.y);
  rest.forEach(({ x, y }) => pen.lineTo(x, y));
  pen.fill();
}

// --- behind the score: sky, crowd and ground ----------------------------------------------------

const ROWS = 60;
const COLUMNS = 672;
const ROW_DEPTH = 0.75;
const ROW_RISE = 0.75;
const FRONT_ROW = 70;
/** Metres between neighbouring seats in the front row. */
const SEAT = (2 * Math.PI * FRONT_ROW) / COLUMNS;

const seatAt = (column: number, row: number, lift = 0): Vec3 => {
  const angle = (column / COLUMNS) * Math.PI * 2;
  const back = FRONT_ROW + row * ROW_DEPTH;
  return [
    CENTRE[0] + Math.sin(angle) * back,
    2.7 + row * ROW_RISE + lift,
    CENTRE[2] + Math.cos(angle) * back,
  ];
};

/**
 * The crowd is a halftone: one dot per seat, smaller towards the back. On the wide camera only
 * every third seat is drawn, so the dots never turn to mush or cost too much.
 */
function drawCrowd(pen: Pen, lens: Lens, picture: Picture, moment: Moment): void {
  const { width, height, batting: home, bowling: away } = picture;
  const { plan, t, fans } = moment;
  const roar = plan?.call === 'six' ? 1 : plan?.call === 'four' || plan?.call === 'out' ? 0.6 : 0;
  const since = plan && roar > 0 ? t - plan.callAt + 260 : -1;
  // a wave starts where the shot went and runs both ways round the ground
  const middle = plan
    ? (Math.atan2(plan.lands[0], plan.lands[2] - CENTRE[2]) / (Math.PI * 2)) * COLUMNS
    : 0;
  const lift = (column: number): number => {
    if (since < 0) return 0;
    const gap = Math.abs(column - middle) % COLUMNS;
    const phase = (since - Math.min(gap, COLUMNS - gap) * 2.4) / 420;
    return phase > 0 && phase < 1 ? Math.sin(phase * Math.PI) * roar * 2.2 : 0;
  };
  const dot = (column: number, row: number, across: number) => {
    const { x, y, scale, depth } = lens.see(seatAt(column, row, lift(column)));
    if (depth < 2 || x < -20 || x > width + 20 || y < -20 || y > height) return;
    const radius = scale * across;
    pen.moveTo(x + radius, y);
    pen.arc(x, y, radius, 0, Math.PI * 2);
  };

  const step = lens.isWide() ? 3 : 1;
  pen.fillStyle = home.shade;
  pen.beginPath();
  for (let column = 0; column < COLUMNS; column += step) {
    const front = lens.see(seatAt(column, 0));
    if (front.depth < 2 || front.x < -40 || front.x > width + 40) continue;
    for (let row = 0; row < ROWS; row += step) {
      dot(column, row, SEAT * step * (0.46 - 0.3 * (row / ROWS)));
    }
  }
  pen.fill();

  pen.fillStyle = home.pop;
  pen.beginPath();
  for (let fan = 0; fan < Math.min(fans, MAX_LIT); fan++) {
    const [column, row] = seatOf(fan, step);
    dot(column, row, SEAT * step * 0.46);
  }
  pen.fill();

  // the wall below the stand is the fielding side's colour
  const wall = (y: number) => circle([CENTRE[0], y, CENTRE[2]], 68);
  strip(pen, lens, wall(0), wall(1.7), away.field);
}

const MAX_LIT = 400;
/** Fans fill the seats behind the batter first, because that is where the camera looks. */
function seatOf(fan: number, step: number): [column: number, row: number] {
  const spread = 9 + fan * 1.1;
  const column = Math.round((noise(fan * 7.3) - 0.5) * 2 * spread);
  const row = Math.floor(noise(fan * 3.1 + 9) * 14);
  const onGrid = (seat: number) => Math.round(seat / step) * step;
  return [(onGrid(column) + COLUMNS) % COLUMNS, onGrid(row)];
}

/**
 * A band between two rings, drawn piece by piece so the part behind the camera drops out. Each
 * piece is outlined in its own colour to hide the join with the next.
 */
function strip(pen: Pen, lens: Lens, low: Vec3[], high: Vec3[], colour: string): void {
  pen.strokeStyle = colour;
  pen.lineWidth = 1.5;
  low.forEach((a, i) => {
    const next = (i + 1) % low.length;
    fill(pen, lens, [a, low[next]!, high[next]!, high[i]!], colour);
    pen.stroke();
  });
}

const MOWN = 9;

export function drawBack(pen: Pen, picture: Picture, moment: Moment): void {
  const { width, height, batting: home } = picture;
  const lens = lensFor(picture, moment);
  pen.fillStyle = home.field;
  pen.fillRect(0, 0, width, height);
  drawCrowd(pen, lens, picture, moment);

  // the outfield, mown in bands across the pitch
  fill(pen, lens, circle([CENTRE[0], 0, CENTRE[2]], 68), home.field);
  for (let z = CENTRE[2] - 68 + MOWN / 2; z < CENTRE[2] + 66; z += MOWN * 2) {
    const half = (at: number) => Math.sqrt(Math.max(0, 66 ** 2 - (at - CENTRE[2]) ** 2));
    const end = z + MOWN;
    fill(
      pen,
      lens,
      [
        [-half(z), 0, z],
        [half(z), 0, z],
        [half(end), 0, end],
        [-half(end), 0, end],
      ],
      home.shade,
    );
  }
  drawRope(pen, lens, picture, moment);
}

function drawRope(pen: Pen, lens: Lens, { batting: home }: Picture, { plan, t }: Moment): void {
  // the rope jumps where a four goes over it
  const hit = plan?.call === 'four' ? progress(t, plan.callAt - 40, plan.callAt + 420) : 0;
  pen.strokeStyle = home.on;
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  const ring = circle([CENTRE[0], 0, CENTRE[2]], ROPE, 160);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const kick = (point: Vec3): Vec3 => {
      if (hit <= 0 || hit >= 1 || !plan) return point;
      const away = Math.hypot(point[0] - plan.lands[0], point[2] - plan.lands[2]);
      return add(point, [
        0,
        2.6 * Math.exp(-away / 7) * Math.sin(hit * Math.PI * 3) * (1 - hit),
        0,
      ]);
    };
    const p = lens.see(kick(a));
    const q = lens.see(kick(b));
    if (p.depth < 1 || q.depth < 1) return;
    pen.lineWidth = clamp(p.scale * 0.32, 1.5, 9);
    pen.beginPath();
    pen.moveTo(p.x, p.y);
    pen.lineTo(q.x, q.y);
    pen.stroke();
  });
}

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
/** How long the umpire stays in shot. */
export const UMPIRE_MS = 900;
const SKIN = ['#8d5532', '#a5673f', '#6f4026', '#b57a4e'];

const kitOf = (shirt: string, ink: string, seat: number, pads?: string): Kit => ({
  shirt,
  trousers: shirt,
  skin: SKIN[seat % SKIN.length]!,
  top: ink,
  pads,
});

/** Batters stand on their own team's colour, so they wear the one that shows up on it. */
export const batterKit = (team: TeamColours, seat: number): Kit =>
  kitOf(team.on, team.ink === team.on ? team.pop : team.ink, seat, team.sheet);

const lensFor = (picture: Picture, { plan, t, interval }: Moment): Lens => {
  return new Lens(
    cameraAt(plan, t, interval),
    { x: picture.width * picture.aim.x, y: picture.height * picture.aim.y },
    picture.height,
  );
};

export function drawFront(pen: Pen, picture: Picture, moment: Moment): void {
  const { width, height, batting: home, bowling: away } = picture;
  const { plan, t, interval } = moment;
  pen.clearRect(0, 0, width, height);
  const lens = lensFor(picture, moment);
  const scene = plan ? sceneTime(plan, t) : 0;
  const untilNext = t - interval;

  drawPitch(pen, lens, picture);
  if (plan && scene > CONTACT && untilNext < -RUN_UP_MS) drawPath(pen, lens, plan, scene, home);

  const shadow = (at: Vec3, radius: number) =>
    fill(pen, lens, circle([at[0], 0.01, at[2]], radius, 14), home.shade);

  // far things first
  const actors: { z: number; draw: () => void }[] = [];
  const actor = (at: Vec3, draw: () => void) => actors.push({ z: lens.see(at).depth, draw });

  FIELD.forEach((spot, i) => {
    if (lens.see(spot).depth < 1) return;
    const chasing = fielderAt(spot, i, plan, scene);
    actor(chasing.at, () => {
      shadow(chasing.at, 0.5);
      drawPlayer(pen, lens, {
        pose: chasing.moving ? running(scene / 55) : FIELDING,
        at: chasing.at,
        faces: chasing.at[2] > BATTER_Z ? -1 : 1,
        kit: kitOf(away.field, away.ink, i),
      });
    });
  });

  const keeper: Vec3 = [-0.4, 0, 31.5];
  actor(keeper, () => {
    shadow(keeper, 0.5);
    const pads = away.sheet;
    drawPlayer(pen, lens, {
      pose: FIELDING,
      at: keeper,
      faces: -1,
      kit: kitOf(away.field, away.ink, 2, pads),
    });
  });

  actor([0, 0, STUMPS_Z], () =>
    drawStumps(
      pen,
      lens,
      STUMPS_Z,
      home,
      untilNext < -RUN_UP_MS ? (plan?.bowledAt ?? null) : null,
      scene,
    ),
  );
  actor([0, 0, 0], () => drawStumps(pen, lens, 0, home, null, 0));

  drawBatters(pen, lens, actor, shadow, moment, scene, home);

  // the bowler: follow-through of this ball, then in again for the next
  const waiting = untilNext > LATE_MS;
  const runningIn = untilNext > -RUN_UP_MS;
  const bowler = kitOf(away.field, away.ink, 1);
  if (runningIn || plan) {
    const runUp = waiting ? 0 : clamp(1 + untilNext / RUN_UP_MS);
    const at: Vec3 = runningIn
      ? [0.45, 0, -7.6 + 6.6 * Math.min(1, runUp / 0.72)]
      : [0.45, 0, -0.9];
    const pose = waiting
      ? AT_EASE
      : runningIn
        ? runInPose(untilNext)
        : poseAt(bowling(plan!.mood), scene);
    actor(at, () => {
      shadow([at[0], 0, at[2] + (runningIn ? 0 : 0.6)], 0.55);
      drawPlayer(pen, lens, { pose, at, faces: 1, kit: bowler });
    });
  }

  if (plan && ballIsVisible(plan, scene, t, interval)) {
    const at = ballAt(plan, scene);
    actor(at, () => drawBall(pen, lens, plan, scene, home, away));
  }
  actors.sort((a, b) => b.z - a.z).forEach(({ draw }) => draw());
  if (plan && t > CONTACT && t < CONTACT + 170 && hitsBat(plan))
    drawImpact(pen, lens, plan, t, home);
  if (plan?.call) drawUmpire(pen, picture, plan, t);
}

/** The umpire steps up in front of the camera and gives the real signal for what just happened. */
function drawUmpire(pen: Pen, { width, height, batting: home }: Picture, shot: Plan, t: number) {
  const since = t - shot.callAt;
  if (since < 0 || since > UMPIRE_MS) return;
  const up =
    overshoot(progress(since, 0, 260)) - easeIn(progress(since, UMPIRE_MS - 200, UMPIRE_MS));
  const camera = { from: [0, 1.45, -9], at: [0, 1.45, 0], zoom: 3.7 } as const;
  const lens = new Lens(camera, { x: width * 0.7, y: height * 0.9 }, height);
  drawPlayer(pen, lens, {
    pose: signalOf(shot.call!, since),
    at: [0, (up - 1) * 1.6, 0],
    faces: -1,
    kit: { shirt: home.sheet, trousers: home.ink, skin: SKIN[2]!, top: home.ink, hat: true },
  });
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

function drawPitch(pen: Pen, lens: Lens, { batting: home }: Picture): void {
  fill(
    pen,
    lens,
    [
      [-1.55, 0, -1.6],
      [1.55, 0, -1.6],
      [1.55, 0, 21.7],
      [-1.55, 0, 21.7],
    ],
    home.sheet,
  );
  const crease = (z: number, half: number) =>
    fill(
      pen,
      lens,
      [
        [-half, 0, z],
        [half, 0, z],
        [half, 0, z + 0.09],
        [-half, 0, z + 0.09],
      ],
      home.ink,
    );
  crease(1.2, 1.55);
  crease(STUMPS_Z - 1.2, 1.55);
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
  pen.lineCap = 'round';
  const line = (a: Vec3, b: Vec3, thick: number, colour: string) => {
    const p = lens.see(a);
    const q = lens.see(b);
    if (p.depth < 1) return;
    pen.strokeStyle = colour;
    pen.lineWidth = Math.max(1, thick * p.scale);
    pen.beginPath();
    pen.moveTo(p.x, p.y);
    pen.lineTo(q.x, q.y);
    pen.stroke();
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

function drawBatters(
  pen: Pen,
  lens: Lens,
  actor: (at: Vec3, draw: () => void) => void,
  shadow: (at: Vec3, radius: number) => void,
  { plan, t, interval }: Moment,
  scene: number,
  home: TeamColours,
): void {
  const striker = batterKit(home, 0);
  const partner = batterKit(home, 3);

  // running between the wickets: one trip per run, both ways
  const total = plan && !plan.ball.wicket && plan.call !== 'wide' ? runsRun(plan) : 0;
  const start = CONTACT + 130;
  const each = 380;
  const trips = total > 0 ? clamp((scene - start) / each, 0, total) : 0;
  const isRunning = trips > 0 && trips < total && t < interval - RUN_UP_MS;
  const settled = t > interval - RUN_UP_MS;
  const along = settled ? 0 : 1 - Math.abs((trips % 2) - 1);
  const turned = Math.floor(trips) % 2 === 1;
  const ends = (k: number) => BATTER_Z + (1.4 - BATTER_Z) * k;

  const strikerAt: Vec3 = isRunning || along > 0 ? [-0.9, 0, ends(along)] : [-0.42, 0, BATTER_Z];
  actor(strikerAt, () => {
    shadow(strikerAt, 0.55);
    const pose =
      along > 0 || isRunning
        ? running(scene / 48, true)
        : settled || !plan
          ? STANCE
          : poseAt(batting(plan.stroke, CONTACT, plan.ball.wicket !== null), scene);
    const movingUp = isRunning && turned;
    drawPlayer(pen, lens, {
      pose,
      at: strikerAt,
      faces: movingUp ? 1 : -1,
      sideOn: !(along > 0 || isRunning),
      kit: striker,
    });
  });

  const partnerAt: Vec3 = [1.5, 0, 1.4 + (BATTER_Z - 1.4) * along];
  actor(partnerAt, () => {
    shadow(partnerAt, 0.55);
    drawPlayer(pen, lens, {
      pose: isRunning ? running(scene / 48 + 2, true) : { ...running(0.9), bat: [0.1, -0.78, 0.1] },
      at: partnerAt,
      faces: isRunning && turned ? -1 : 1,
      kit: partner,
    });
  });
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

/** A comic-book burst for the few frames the picture is frozen. */
function drawImpact(pen: Pen, lens: Lens, plan: Plan, t: number, home: TeamColours): void {
  const k = progress(t, CONTACT, CONTACT + 170);
  const { x, y, scale } = lens.see(ballAt(plan, CONTACT));
  const big = plan.ball.runsBat >= 4 ? 1.5 : 0.8;
  const reach = scale * big * easeOut(k);
  pen.strokeStyle = home.on;
  pen.lineCap = 'round';
  pen.lineWidth = Math.max(2, scale * 0.09 * (1 - k));
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.3;
    const inner = reach * (0.35 + 0.5 * k);
    pen.beginPath();
    pen.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    pen.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    pen.stroke();
  }
}
