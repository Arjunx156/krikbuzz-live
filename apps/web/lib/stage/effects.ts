import type { TeamColours } from '../teams';
import { Lens } from './camera';
import { CONTACT, type Plan } from './delivery';
import { easeIn, easeOut, noise, overshoot, progress } from './ease';
import { drawPlayer } from './figure';
import { blend } from './light';
import type { Pen, Picture } from './picture';
import { signalOf } from './poses';
import { umpireKit } from './umpire';

/** The graphics laid over the play: light, the hit, the umpire's window and the flying paper. */

/** How long a big hit is only shapes and two colours. Any longer and it would read as a flash. */
export const IMPACT_MS = 80;
const LINES_MS = 230;
/** How long the umpire stays in shot. */
export const UMPIRE_MS = 1000;
/** tan(12 degrees): the slope of everything that leans. */
const LEAN = 0.2126;

interface Point {
  x: number;
  y: number;
}

/** Floodlight beams. They sway on their own, and swing for a moment after a call. */
export function drawBeams(
  pen: Pen,
  { width, height }: { width: number; height: number },
  clock: number,
  sinceCall: number,
): void {
  const swing = sinceCall > 0 ? Math.sin(sinceCall / 170) * Math.exp(-sinceCall / 900) : 0;
  pen.fillStyle = '#ffffff';
  pen.globalAlpha = 0.08 + 0.08 * Math.abs(swing);
  [0.12, 0.46, 0.94].forEach((from, i) => {
    const lean = -0.32 + 0.05 * Math.sin(clock / 2600 + i * 2) + swing * (0.3 + i * 0.08);
    const x = width * from;
    const reach = height * 0.75;
    pen.beginPath();
    pen.moveTo(x - width * 0.02, 0);
    pen.lineTo(x + width * 0.05, 0);
    pen.lineTo(x + width * 0.15 + lean * reach, reach);
    pen.lineTo(x - width * 0.1 + lean * reach, reach);
    pen.fill();
  });
  pen.globalAlpha = 1;
}

/** Lines rushing in from the edges towards the bat, as a comic draws a blow. */
export function drawFocusLines(
  pen: Pen,
  { width, height }: Picture,
  at: Point,
  t: number,
  colour: string,
): void {
  const k = progress(t, CONTACT, CONTACT + LINES_MS);
  if (k >= 1 || t < CONTACT) return;
  const far = Math.hypot(width, height);
  const step = Math.floor((t - CONTACT) / 50);
  pen.fillStyle = colour;
  pen.globalAlpha = 0.9 * (1 - k);
  pen.beginPath();
  for (let i = 0; i < 34; i++) {
    const angle = ((i + noise(i + step * 40)) / 34) * Math.PI * 2;
    const half = 0.008 + 0.022 * noise(i * 3 + step);
    const tip = height * (0.2 + 0.25 * noise(i * 7 + step) + 0.5 * easeIn(k));
    const spot = (a: number, away: number): [number, number] => [
      at.x + Math.cos(a) * away,
      at.y + Math.sin(a) * away,
    ];
    pen.moveTo(...spot(angle, tip));
    pen.lineTo(...spot(angle - half, far));
    pen.lineTo(...spot(angle + half, far));
    pen.closePath();
  }
  pen.fill();
  pen.globalAlpha = 1;
}

/** A jagged star where bat meets ball. */
export function drawStar(pen: Pen, at: Point, reach: number, t: number, colours: string[]): void {
  const k = progress(t, CONTACT, CONTACT + 200);
  if (k <= 0 || k >= 1) return;
  const points = 11;
  colours.forEach((colour, ring) => {
    const size = reach * overshoot(progress(k, 0, 0.5), 2.4) * (1 - ring * 0.38) * (1 - easeIn(k));
    pen.fillStyle = colour;
    pen.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const angle = (i / points) * Math.PI + 0.2 + ring * 0.15;
      const away = size * (i % 2 ? 0.44 : 0.8 + 0.4 * noise(i + ring * 30));
      pen.lineTo(at.x + Math.cos(angle) * away, at.y + Math.sin(angle) * away);
    }
    pen.fill();
  });
}

/** He gets his own window, cut along the slash, and gives the real signal for what happened. */
export function drawUmpire(pen: Pen, picture: Picture, shot: Plan, t: number): void {
  const { width, height, batting: home } = picture;
  const since = t - shot.callAt;
  if (since < 0 || since > UMPIRE_MS) return;
  const leaving = easeIn(progress(since, UMPIRE_MS - 220, UMPIRE_MS));
  const open = easeOut(progress(since, 0, 300)) * (1 - leaving);

  const top = height * 0.5;
  const right = width + 4;
  const edge = right - (right - width * 0.47) * open;
  const window = () => {
    pen.beginPath();
    pen.moveTo(edge, top);
    pen.lineTo(right + height, top);
    pen.lineTo(right + height, height);
    pen.lineTo(edge - (height - top) * LEAN, height);
    pen.closePath();
  };
  // a strip of the other colour leads the way
  pen.save();
  pen.translate(-width * 0.035, 0);
  pen.fillStyle = home.on;
  window();
  pen.fill();
  pen.restore();

  const centre = { x: width * 0.72, y: height * 1.02 };
  pen.save();
  window();
  pen.clip();
  pen.fillStyle = home.pop;
  pen.fill();
  drawRays(pen, centre, height, since / 2400, blend(home.pop, home.onPop, 0.14));
  pen.restore();

  const up = overshoot(progress(since, 80, 360)) - leaving;
  const camera = { from: [0, 1.45, -9], at: [0, 1.45, 0], zoom: 4.1 } as const;
  const lens = new Lens(camera, { x: centre.x, y: height * 0.88 }, height);
  drawPlayer(pen, lens, {
    pose: signalOf(shot.call!, since - 80),
    at: [0, (up - 1) * 1.6, 0],
    faces: -1,
    kit: umpireKit(home),
  });
}

/** A sunburst that turns slowly. */
function drawRays(pen: Pen, at: Point, far: number, turn: number, colour: string): void {
  const rays = 15;
  pen.fillStyle = colour;
  pen.beginPath();
  for (let i = 0; i < rays; i++) {
    const from = ((i + turn) / rays) * Math.PI * 2;
    const to = from + Math.PI / rays;
    pen.moveTo(at.x, at.y);
    pen.lineTo(at.x + Math.cos(from) * far * 2, at.y + Math.sin(from) * far * 2);
    pen.lineTo(at.x + Math.cos(to) * far * 2, at.y + Math.sin(to) * far * 2);
    pen.closePath();
  }
  pen.fill();
}

const PAPERS = 64;
const FALL_MS = 1500;

/** Paper thrown from the stands: small leaning slips in both sides' colours. */
export function drawPaper(
  pen: Pen,
  { width, height, batting, bowling }: Picture,
  since: number,
): void {
  if (since < 0 || since > FALL_MS + 500) return;
  const colours = [batting.pop, batting.on, bowling.field, batting.sheet];
  const size = Math.min(width, height) * 0.028;
  for (let i = 0; i < PAPERS; i++) {
    const k = (since - noise(i) * 500) / FALL_MS;
    if (k <= 0 || k >= 1) continue;
    // out from the top corners, then down with the wind
    const side = i % 2 ? 1 : -1;
    const x =
      width * (0.5 + side * (0.62 - 1.1 * noise(i * 5) * easeOut(k))) +
      Math.sin(k * 9 + i) * size * 1.5;
    const y = height * (-0.1 + 0.2 * noise(i * 3) + 1.15 * k ** 1.4);
    const tumble = Math.cos(k * 16 + i * 2);
    pen.save();
    pen.translate(x, y);
    pen.rotate(Math.sin(k * 5 + i) * 0.9);
    pen.transform(1, 0, -LEAN, 1, 0, 0);
    pen.fillStyle = colours[i % colours.length]!;
    pen.fillRect(-size * 0.35, (-size / 2) * tumble, size * 0.7, size * tumble);
    pen.restore();
  }
}

/** Halftone: dots that grow towards the bottom of the picture, like the shading in a printed poster. */
export function halftone(width: number, height: number, density: number, team: TeamColours) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const pen = canvas.getContext('2d')!;
  pen.scale(density, density);
  pen.fillStyle = team.ink;
  pen.globalAlpha = 0.16;
  const gap = Math.max(7, Math.min(width, height) / 62);
  pen.beginPath();
  for (let row = 0; row * gap * 0.5 < height; row++) {
    const y = height - row * gap * 0.5;
    for (let x = (row % 2) * gap * 0.5; x < width + gap; x += gap) {
      // darkest in the bottom left corner, gone by the middle
      const k = 1 - (height - y) / (height * 0.4) - (x / width) * 0.35;
      if (k <= 0.08) continue;
      const radius = gap * 0.42 * Math.sqrt(k);
      pen.moveTo(x + radius, y);
      pen.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
  pen.fill();
  return canvas;
}
