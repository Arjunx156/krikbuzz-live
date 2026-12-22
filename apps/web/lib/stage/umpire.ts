import type { TeamColours } from '../teams';
import { Lens } from './camera';
import { drawPlayer, type Kit } from './figure';
import { blend } from './light';
import { signalOf, type Signal } from './poses';

export const umpireKit = ({ sheet, ink }: TeamColours): Kit => ({
  shirt: sheet,
  trousers: ink,
  trim: blend(sheet, ink, 0.2),
  night: ink,
  skin: '#7d4a2c',
  headgear: 'hat',
  headColour: ink,
  beard: true,
});

const WAIST = 1;
const AWAY = 9;

/** The umpire from the waist up, filling a small canvas. `since` is how long the arms have moved. */
export function drawSignal(
  pen: CanvasRenderingContext2D,
  { width, height }: { width: number; height: number },
  team: TeamColours,
  call: Signal,
  since: number,
): void {
  pen.clearRect(0, 0, width, height);
  // pixels to the metre: raised arms have to fit the height and spread arms the width
  const scale = Math.min(width / 1.9, height / 1.95);
  const camera = { from: [0, WAIST, -AWAY], at: [0, WAIST, 0], zoom: scale * AWAY } as const;
  drawPlayer(pen, new Lens(camera, { x: width / 2, y: height }, 1), {
    pose: signalOf(call, since),
    at: [0, 0, 0],
    faces: -1,
    kit: umpireKit(team),
  });
}
