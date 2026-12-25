'use client';

import type { Ball } from '@krikbuzz/shared';
import { useMemo, useState, type CSSProperties } from 'react';
import { inFocus } from '@/lib/focus';
import { useMatch } from '@/lib/match';
import { FROM, landing, shotsOf } from '@/lib/shots';
import { kindOf } from './BallTile';

const BAT = `${FROM.x} ${FROM.y.toFixed(1)}`;

/** Every shot of this innings, drawn on the grass from the bat to where it went. */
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
        <path d={`M${BAT}L${x} ${y}`} />
        {(kind === 'wicket' || ball.seq === newest) && <circle cx={x} cy={y} r={2.4} />}
      </g>
    );
  });
}

/** Where one ball went, on a ground the size of a coin. */
export function ShotMap({ ball, className }: { ball: Ball; className: string }) {
  if (!ball.shot) return null;
  const { x, y } = landing(ball.shot, ball.runsBat);
  return (
    <svg aria-hidden viewBox="-100 -100 200 200" className={`coin ${className}`}>
      <g transform="rotate(24)" data-kind={kindOf(ball)}>
        <path className="pitch" d="M-6-17h12v34h-12z" />
        <path d={`M${BAT}L${x} ${y}`} />
        <circle cx={x} cy={y} r="13" />
      </g>
    </svg>
  );
}
