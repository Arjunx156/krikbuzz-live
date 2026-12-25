'use client';

import { useMemo } from 'react';
import { useMatch } from '@/lib/match';
import { FROM, shotsOf } from '@/lib/shots';

/** Every scoring shot of this innings, drawn on the grass from the bat to where it went. */
export function Shots() {
  const balls = useMatch((state) => state.balls);
  const live = useMatch((state) => state.animate);
  const lines = useMemo(() => shotsOf(balls), [balls]);
  const newest = balls.at(-1)?.seq;
  return lines.map(({ seq, x, y, runs }) => {
    const isNew = seq === newest;
    return (
      <g key={seq}>
        <path
          className="shot"
          data-runs={runs}
          data-new={(isNew && live) || undefined}
          style={{ transformOrigin: `${FROM.x}px ${FROM.y}px` }}
          d={`M${FROM.x} ${FROM.y.toFixed(1)}L${x} ${y}`}
        />
        {isNew && <circle className="landed" cx={x} cy={y} r={2.2} fill="#fff" />}
      </g>
    );
  });
}

/** One shot on a ground the size of a coin. */
export function ShotMap({ x, y, className }: { x: number; y: number; className: string }) {
  return (
    <svg aria-hidden viewBox="-120 -120 240 240" className={`flex-none ${className}`}>
      <g transform="rotate(24)" fill="none" stroke="currentColor">
        <circle r="98" strokeWidth="5" strokeOpacity=".55" />
        <path d="M-5-16h10v32h-10z" fill="currentColor" stroke="none" fillOpacity=".55" />
        <path
          d={`M${FROM.x} ${FROM.y.toFixed(1)}L${x} ${y}`}
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx={x} cy={y} r="11" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}
