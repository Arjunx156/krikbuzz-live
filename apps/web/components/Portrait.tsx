'use client';

import { useEffect, useRef } from 'react';
import { Lens, type Camera } from '@/lib/stage/camera';
import { drawPlayer } from '@/lib/stage/figure';
import { AT_EASE, DESPAIR, DRIVEN, running, signalOf, type Pose } from '@/lib/stage/poses';
import { batterKit, fieldingKit } from '@/lib/stage/scene';
import { umpireKit } from '@/lib/stage/umpire';
import { coloursOf, type TeamColours } from '@/lib/teams';

const POSES = {
  'at ease': AT_EASE,
  'walking out': running(0.3, true),
  driving: DRIVEN,
  despair: DESPAIR,
  four: signalOf('four', 1530),
  six: signalOf('six', 1000),
  out: signalOf('out', 1000),
} satisfies Record<string, Pose>;

const KITS = {
  batter: batterKit,
  bowler: (team: TeamColours, name: string) =>
    batterKit(team, name, { pads: undefined, headgear: 'hair' }),
  fielder: fieldingKit,
  umpire: umpireKit,
};

const AWAY = 20;

/**
 * One person standing still, drawn by the same code as the match, so Vaswani on a card is the
 * Vaswani on the pitch. `from` and `to` are the heights in metres at the bottom and top of the box.
 */
export function Portrait(props: {
  role: keyof typeof KITS;
  team: string;
  name?: string;
  pose?: keyof typeof POSES;
  from: number;
  to: number;
  sideOn?: boolean;
  className?: string;
}) {
  const { role, team, name = '', pose = 'at ease', from, to, sideOn = false, className } = props;
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current!;
    const pen = element.getContext('2d')!;
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width === 0) return;
      const density = Math.min(devicePixelRatio, 2);
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      pen.setTransform(density, 0, 0, density, 0, 0);
      const middle = (from + to) / 2;
      const camera: Camera = {
        from: sideOn ? [-AWAY, middle, 0] : [0, middle, -AWAY],
        at: [0, middle, 0],
        zoom: (height / (to - from)) * AWAY,
      };
      drawPlayer(pen, new Lens(camera, { x: width / 2, y: height / 2 }, 1), {
        pose: POSES[pose],
        at: [0, 0, 0],
        faces: -1,
        sideOn,
        kit: KITS[role](coloursOf(team), name),
      });
    });
    resize.observe(element);
    return () => resize.disconnect();
  }, [role, team, name, pose, from, to, sideOn]);

  return <canvas ref={canvas} aria-hidden className={`pointer-events-none ${className ?? ''}`} />;
}
