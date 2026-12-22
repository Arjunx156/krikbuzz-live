import type { TeamColours } from '../teams';
import { add, type Lens, type Vec3 } from './camera';
import { CENTRE, ROPE } from './delivery';
import { clamp, noise, progress } from './ease';
import { drawBeams } from './effects';
import { bigFont } from './figure';
import { blend } from './light';
import { circle, fill, lensFor, type Moment, type Pen, type Picture } from './picture';

/** Everything behind the score: the stands, the boards round the boundary and the outfield. */

export function drawBack(pen: Pen, picture: Picture, moment: Moment): void {
  const { width, height, batting: home } = picture;
  const lens = lensFor(picture, moment);
  pen.fillStyle = lens.isWide() ? home.field : home.stand;
  pen.fillRect(0, 0, width, height);
  if (lens.isWide()) drawSkyline(pen, lens, home);
  drawCrowd(pen, lens, picture, moment);
  drawBeams(pen, picture, moment.clock, moment.plan?.call ? moment.t - moment.plan.callAt : -1);
  drawOutfield(pen, lens, home);
  drawBoards(pen, lens, picture, moment);
  drawRope(pen, lens, picture, moment);
}

// --- the crowd ----------------------------------------------------------------------------------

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
    1.75 + row * ROW_RISE + lift,
    CENTRE[2] + Math.cos(angle) * back,
  ];
};

const EMPTY = 3;
/** What everybody wears, picked once: one of three shades, or nobody there. Aisles are empty. */
const WEARS = Uint8Array.from({ length: ROWS * COLUMNS }, (_, seat) => {
  const column = seat % COLUMNS;
  const row = Math.floor(seat / COLUMNS);
  const aisle = column % 42 < 2 || row % 17 === 16;
  const pick = noise(seat * 0.37 + 5);
  return aisle || pick > 0.94 ? EMPTY : pick > 0.72 ? 2 : pick > 0.4 ? 1 : 0;
});

/**
 * A person per seat. On the wide camera only every third seat is drawn and people turn into dots,
 * so the stand never turns to mush or costs too much.
 */
function drawCrowd(pen: Pen, lens: Lens, picture: Picture, moment: Moment): void {
  const { width, height, batting: home } = picture;
  const { plan, t, fans } = moment;
  const roar = plan?.call === 'six' ? 1 : plan?.call === 'four' || plan?.call === 'out' ? 0.7 : 0;
  const since = plan && roar > 0 ? t - plan.callAt + 260 : -1;
  // a wave starts where the shot went and runs both ways round the ground
  const middle = plan
    ? (Math.atan2(plan.lands[0], plan.lands[2] - CENTRE[2]) / (Math.PI * 2)) * COLUMNS
    : 0;
  /** 0 is sitting down, 1 is off their feet with both arms up. */
  const cheer = (column: number, row: number): number => {
    if (since < 0) return 0;
    const gap = Math.abs(column - middle) % COLUMNS;
    const phase =
      (since - Math.min(gap, COLUMNS - gap) * 2.4 - noise(column + row * 9) * 160) / 700;
    return phase > 0 && phase < 1 ? Math.sin(phase * Math.PI) * roar : 0;
  };

  const step = lens.isWide() ? 3 : 1;
  const person = (column: number, row: number): void => {
    const up = cheer(column, row);
    const spot = lens.see(seatAt(column, row, up * 0.55));
    // nobody sits quite straight, and they are big enough to hide the row behind them
    const fidget = noise(column * 1.7 + row * 31);
    const size = spot.scale * SEAT * step * (0.6 + 0.12 * fidget);
    const x = spot.x + (fidget - 0.5) * size * 0.45;
    const { y } = spot;
    if (spot.depth < 2 || x < -size || x > width + size || y < -size * 2 || y > height) return;
    if (size < 6) {
      pen.moveTo(x + size * 0.7, y);
      pen.arc(x, y, size * 0.7, 0, Math.PI * 2);
      return;
    }
    // shoulders, neck and head in one line
    pen.moveTo(x - size, y + size * 1.3);
    pen.bezierCurveTo(x - size, y + size * 0.1, x - size * 0.5, y, x - size * 0.2, y - size * 0.08);
    pen.lineTo(x - size * 0.2, y - size * 0.2);
    pen.arc(x, y - size * 0.5, size * 0.37, Math.PI * 0.68, Math.PI * 2.32);
    pen.lineTo(x + size * 0.2, y - size * 0.08);
    pen.bezierCurveTo(x + size * 0.5, y, x + size, y + size * 0.1, x + size, y + size * 1.3);
    pen.closePath();
    if (up < 0.15) return;
    for (const side of [-1, 1]) {
      const hand = y - size * (0.1 + 1.6 * up);
      pen.moveTo(x + side * size, y + size * 0.7);
      pen.lineTo(x + side * size * 1.12, hand);
      pen.arc(x + side * size, hand, size * 0.13, 0, Math.PI * 2);
      pen.lineTo(x + side * size * 0.5, y + size * 0.15);
      pen.closePath();
    }
  };

  // the seats this camera can see
  const columns: number[] = [];
  for (let column = 0; column < COLUMNS; column += step) {
    const front = lens.see(seatAt(column, 0));
    if (front.depth > 2 && front.x > -40 && front.x < width + 40) columns.push(column);
  }
  const { stand, field, ink } = home;
  const shades = [blend(stand, field, 0.6), blend(stand, ink, 0.17), blend(stand, field, 0.28)];
  // back rows first, so nobody sits on the heads in front
  for (let row = ROWS - 1 - ((ROWS - 1) % step); row >= 0; row -= step) {
    const { y } = lens.see(seatAt(columns[columns.length >> 1] ?? 0, row));
    if (y < -60 || y > height + 60) continue;
    shades.forEach((shade, wears) => {
      pen.fillStyle = shade;
      pen.beginPath();
      for (const column of columns) {
        if (WEARS[row * COLUMNS + column] === wears) person(column, row);
      }
      pen.fill();
    });
  }

  // one lit seat for every fan who is connected right now
  pen.fillStyle = home.pop;
  pen.beginPath();
  for (let fan = 0; fan < Math.min(fans, MAX_LIT); fan++) person(...seatOf(fan, step));
  pen.fill();
}

const MAX_LIT = 400;
/** Fans fill the front rows behind the batter first, where the score doesn't cover them. */
function seatOf(fan: number, step: number): [column: number, row: number] {
  const spread = 9 + fan * 1.1;
  const column = Math.round((noise(fan * 7.3) - 0.5) * 2 * spread);
  const row = Math.floor(noise(fan * 3.1 + 9) * Math.min(14, 3 + fan / 6));
  const onGrid = (seat: number) => Math.round(seat / step) * step;
  return [(onGrid(column) + COLUMNS) % COLUMNS, onGrid(row)];
}

const TOP_ROW: number = 2.2 + ROWS * ROW_RISE;
const TOWERS = 8;

/** Only the wide camera sees over the stands: the roof line, and the towers with the lights on. */
function drawSkyline(pen: Pen, lens: Lens, { stand, ink, sheet }: TeamColours): void {
  const back = FRONT_ROW + ROWS * ROW_DEPTH;
  const dark = blend(stand, ink, 0.45);
  for (let i = 0; i < TOWERS; i++) {
    const angle = ((i + 0.35) / TOWERS) * Math.PI * 2;
    const at = (height: number): Vec3 => [
      CENTRE[0] + Math.sin(angle) * (back + 6),
      height,
      CENTRE[2] + Math.cos(angle) * (back + 6),
    ];
    const foot = lens.see(at(TOP_ROW));
    const head = lens.see(at(TOP_ROW + 21));
    if (head.depth < 2) continue;
    const metre = head.scale;
    pen.fillStyle = dark;
    pen.fillRect(head.x - metre * 0.7, head.y, metre * 1.4, foot.y - head.y);
    pen.fillRect(head.x - metre * 6.5, head.y - metre * 4.4, metre * 13, metre * 8.8);
    pen.fillStyle = sheet;
    pen.beginPath();
    for (let lamp = 0; lamp < 15; lamp++) {
      const x = head.x + ((lamp % 5) - 2) * metre * 2.4;
      const y = head.y + (Math.floor(lamp / 5) - 1) * metre * 2.6;
      pen.moveTo(x + metre * 0.95, y);
      pen.arc(x, y, metre * 0.95, 0, Math.PI * 2);
    }
    pen.fill();
  }
  const low = circle([CENTRE[0], 0, CENTRE[2]], FRONT_ROW, 72);
  const high = circle([CENTRE[0], TOP_ROW, CENTRE[2]], back, 72);
  low.forEach((a, i) => {
    const next = (i + 1) % low.length;
    if (lens.see(a).depth < 1 || lens.see(high[i]!).depth < 1) return;
    fill(pen, lens, [a, low[next]!, high[next]!, high[i]!], stand);
    // the same colour again as an outline, to close the hairline between two pieces
    pen.strokeStyle = stand;
    pen.lineWidth = 1.5;
    pen.stroke();
  });
}

// --- the boards ---------------------------------------------------------------------------------

const BOARDS = 96;
const BOARD_RING = 68;
const BOARD_HEIGHT = 1.45;
/** Pixels in the painted strip, and how many of them one board shows. */
const STRIP = 96;
const PER_BOARD = Math.round((((2 * Math.PI * BOARD_RING) / BOARDS) * STRIP) / BOARD_HEIGHT);

let strip: { key: string; loop: number; canvas: HTMLCanvasElement } | null = null;

/** The words are painted once on a long strip, and every board shows its own piece of it. */
function stripOf(words: string, background: string, ink: string) {
  // the display font can arrive after the first frame, and then the strip has to be painted again
  const font = bigFont(STRIP * 0.74);
  const key = [words, background, ink, document.fonts.check(font)].join();
  if (strip?.key === key) return strip;
  const canvas = strip?.canvas ?? document.createElement('canvas');
  const pen = canvas.getContext('2d')!;
  pen.font = font;
  const loop = Math.ceil(pen.measureText(words).width);
  canvas.width = loop + PER_BOARD * 1.5;
  canvas.height = STRIP;
  pen.fillStyle = background;
  pen.fillRect(0, 0, canvas.width, STRIP);
  pen.fillStyle = ink;
  pen.font = font;
  pen.textBaseline = 'middle';
  for (let x = 0; x < canvas.width; x += loop) pen.fillText(words, x, STRIP * 0.54);
  // the gaps between the rows of lamps
  pen.fillStyle = background;
  pen.globalAlpha = 0.35;
  for (let y = 0; y < STRIP; y += 6) pen.fillRect(0, y, canvas.width, 1.5);
  strip = { key, loop, canvas };
  return strip;
}

function drawBoards(pen: Pen, lens: Lens, picture: Picture, { plan, t, clock }: Moment): void {
  const { width, batting: home, bowling: away, names } = picture;
  const call = plan?.call && t > plan.callAt - 200 ? plan.call : null;
  const loud = call === 'four' || call === 'six' || call === 'out';
  const { canvas, loop } = loud
    ? stripOf(`${call.toUpperCase()} / `, home.pop, home.onPop)
    : stripOf(`KRIKBUZZ LIVE / ${names} / `, away.field, away.on);
  const scroll = loud ? (t - plan!.callAt + 200) * 0.5 : clock * 0.03;

  // stretched a touch, so the words go round the ground a whole number of times without a join
  const share = (loop * Math.round((BOARDS * PER_BOARD) / loop)) / BOARDS;
  const low = circle([CENTRE[0], 0, CENTRE[2]], BOARD_RING, BOARDS);
  low.forEach((a, i) => {
    const b = low[(i + 1) % BOARDS]!;
    const foot = lens.see(a);
    const next = lens.see(b);
    const top = lens.see(add(a, [0, BOARD_HEIGHT, 0]));
    if (foot.depth < 2 || next.depth < 2 || next.x < 0 || foot.x > width) return;
    pen.save();
    // one flat board: the picture's corner, then where its right and bottom edges point
    pen.transform(
      (next.x - foot.x) / PER_BOARD,
      (next.y - foot.y) / PER_BOARD,
      (foot.x - top.x) / STRIP,
      (foot.y - top.y) / STRIP,
      top.x,
      top.y,
    );
    // a hair too wide, to hide the join with the next one
    pen.drawImage(
      canvas,
      (i * share + scroll) % loop,
      0,
      share,
      STRIP,
      0,
      0,
      PER_BOARD + 1.5,
      STRIP,
    );
    pen.restore();
  });
}

// --- the outfield -------------------------------------------------------------------------------

const MOWN = 9;

function drawOutfield(pen: Pen, lens: Lens, home: TeamColours): void {
  const { field, shade, ink } = home;
  fill(pen, lens, circle([CENTRE[0], 0, CENTRE[2]], BOARD_RING, 96), field);
  // mown in bands across the pitch
  for (let z = CENTRE[2] - 68 + MOWN / 2; z < CENTRE[2] + 66; z += MOWN * 2) {
    const half = (at: number) => Math.sqrt(Math.max(0, 67 ** 2 - (at - CENTRE[2]) ** 2));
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
      shade,
    );
  }
  // the boards stand in their own shadow
  const outer = circle([CENTRE[0], 0, CENTRE[2]], BOARD_RING, 96);
  const inner = circle([CENTRE[0], 0, CENTRE[2]], BOARD_RING - 2.6, 96);
  const dark = blend(shade, ink, 0.3);
  outer.forEach((a, i) => {
    const next = (i + 1) % outer.length;
    if (lens.see(a).depth > 1) fill(pen, lens, [a, outer[next]!, inner[next]!, inner[i]!], dark);
  });
  drawInnerCircle(pen, lens, home);
}

/** The 30-yard circle: a half circle round each set of stumps, joined by straight lines. */
const INNER_CIRCLE: Vec3[] = Array.from({ length: 64 }, (_, i) => {
  const angle = (i / 64) * Math.PI * 2;
  const end = Math.cos(angle) > 0 ? 20.1 : 0;
  return [Math.sin(angle) * 27.4, 0, end + Math.cos(angle) * 27.4];
});

function drawInnerCircle(pen: Pen, lens: Lens, { sheet }: TeamColours): void {
  pen.fillStyle = sheet;
  for (const at of INNER_CIRCLE) {
    const { x, y, scale, depth } = lens.see(at);
    if (depth < 2) continue;
    pen.beginPath();
    pen.ellipse(x, y, scale * 0.3, Math.max(1, scale * 0.05), 0, 0, Math.PI * 2);
    pen.fill();
  }
}

function drawRope(pen: Pen, lens: Lens, { batting: home }: Picture, { plan, t }: Moment): void {
  // the rope jumps where a four goes over it
  const hit = plan?.call === 'four' ? progress(t, plan.callAt - 40, plan.callAt + 420) : 0;
  pen.lineCap = 'butt';
  const ring = circle([CENTRE[0], 0.1, CENTRE[2]], ROPE, 160);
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
    // padded cushions, in turn plain and bright
    pen.strokeStyle = i % 4 === 0 ? home.pop : home.on;
    pen.lineWidth = clamp(p.scale * 0.34, 1.5, 12);
    pen.beginPath();
    pen.moveTo(p.x, p.y);
    pen.lineTo(q.x, q.y);
    pen.stroke();
  });
}
