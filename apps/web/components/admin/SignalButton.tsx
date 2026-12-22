'use client';

import { useEffect, useRef } from 'react';
import { useStill } from '@/lib/prefs';
import type { Signal } from '@/lib/stage/poses';
import { drawSignal } from '@/lib/stage/umpire';
import type { TeamColours } from '@/lib/teams';

/** How long the arms keep moving after a press. It ends with the arm out for a four. */
const SIGNAL_MS = 1530;

/** A button with the umpire's own signal for it. Pointing at it or pressing it makes him signal. */
export function SignalButton(props: {
  call: Signal;
  label: string;
  team: TeamColours;
  tone: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { call, label, team, tone, disabled, onPress } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<() => void>(() => undefined);
  const still = useStill();

  useEffect(() => {
    const element = canvas.current!;
    const pen = element.getContext('2d')!;
    const size = { width: 0, height: 0 };
    let frame = 0;
    const draw = (since: number) => drawSignal(pen, size, team, call, since);

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      const density = Math.min(devicePixelRatio, 2);
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      pen.setTransform(density, 0, 0, density, 0, 0);
      Object.assign(size, { width, height });
      draw(SIGNAL_MS);
    });
    resize.observe(element);

    play.current = () => {
      if (still) return;
      cancelAnimationFrame(frame);
      const start = performance.now();
      const tick = (now: number) => {
        const since = Math.min(SIGNAL_MS, Math.max(0, now - start));
        draw(since);
        if (since < SIGNAL_MS) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [call, team, still]);

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`Make the next ball a ${label.toLowerCase()}`}
      onPointerEnter={() => play.current()}
      onClick={() => {
        play.current();
        onPress();
      }}
      className={`press relative h-64 overflow-hidden text-left disabled:opacity-60 ${tone}`}
    >
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
      <span className="absolute top-4 left-4 text-3xl big">{label}</span>
    </button>
  );
}
