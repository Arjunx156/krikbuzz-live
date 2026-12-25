'use client';

import type { Ball } from '@krikbuzz/shared';
import { useMemo, useState, type CSSProperties } from 'react';
import { inFocus } from '@/lib/focus';
import { useMatch } from '@/lib/match';
import { FROM, landing, shotsOf } from '@/lib/shots';
import { kindOf } from './BallTile';

const BAT = `${FROM.x} ${FROM.y.toFixed(1)}`;

const THREAD = ['under', 'thread', 'twist'];

/** Every shot of this innings, sewn onto the grass from the bat to where it went. */
export function Shots() {
  const balls = useMatch((state) => state.balls);
  const focus = useMatch((state) => state.focus);
  const lines = useMemo(() => shotsOf(balls), [balls]);
  const newest = balls.at(-1)?.seq ?? 0;
  // the first ones run out in turn, and after that a new one goes right away
  const [opening, setOpening] = useState(newest);
  if (opening === 0 && newest > 0) setOpening(newest);
  return lines.map(({ ball, x, y }, i) => {
    const kind = kindOf(ball);
    return (
      <g
        key={ball.seq}
        className="shot"
        data-kind={kind}
        data-faded={!inFocus(ball, focus) || undefined}
        style={{ '--bat': `0 ${FROM.y}px`, '--i': ball.seq <= opening ? i : 0 } as CSSProperties}
      >
        {/* a thread: its shadow on the grass, the thread, and the twist in it */}
        {THREAD.map((part) => (
          <path key={part} className={part} d={`M${BAT}L${x} ${y}`} />
        ))}
        {(kind === 'wicket' || ball.seq === newest) && <circle cx={x} cy={y} r={2.6} />}
      </g>
    );
  });
}

/** Where one ball went, on a ground the size of a button. */
export function ShotMap({ ball, className }: { ball: Ball; className: string }) {
  if (!ball.shot) return null;
  const { x, y } = landing(ball.shot, ball.runsBat);
  return (
    <svg aria-hidden viewBox="-112 -112 224 224" className={`button-ground ${className}`}>
      <g transform="rotate(24)" data-kind={kindOf(ball)}>
        <path d={`M${BAT}L${x} ${y}`} />
        <circle cx={x} cy={y} r="13" />
      </g>
    </svg>
  );
}
