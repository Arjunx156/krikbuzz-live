'use client';

import type { Ball } from '@krikbuzz/shared';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useMatch } from '@/lib/match';
import { surname } from '@/lib/overs';

const ROPE = 92;
const RUNS = ['1', '2', '3', '4', '6'] as const;

/** Where a shot finished, seen from above with the bowler at the top. */
function endOf({ shot, runsBat }: Ball): [x: number, y: number] {
  const angle = (shot!.angleDeg * Math.PI) / 180;
  const length = runsBat === 6 ? ROPE + 14 : Math.max(16, shot!.distance * ROPE);
  return [Math.sin(angle) * length, -Math.cos(angle) * length];
}

/**
 * Every scoring shot of the innings from above. It is drawn bigger than the screen, so sixes leave
 * the picture as well as the ground.
 */
export function WagonWheel() {
  const shots = useMatch(
    useShallow((state) => {
      const last = state.balls.at(-1);
      return state.balls.filter(
        (ball) => ball.shot && ball.instance === last?.instance && ball.innings === last.innings,
      );
    }),
  );
  const batters = useMatch(
    useShallow((state) => {
      const last = state.balls.at(-1);
      return last ? [last.batter, last.nonStriker].sort() : [];
    }),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const who = picked && batters.includes(picked) ? picked : null;
  const shown = who ? shots.filter((ball) => ball.batter === who) : shots;
  const count = (runs: string) => shown.filter((ball) => String(ball.runsBat) === runs).length;
  const summary = RUNS.map((runs) => `${count(runs)} scored ${runs}`).join(', ');

  return (
    <section aria-labelledby="wheel-title" className="far overflow-hidden bg-field pt-10 text-on">
      <div className="px-4 sm:px-6">
        <h2 id="wheel-title" className="heading">
          Where the runs came
        </h2>
        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Whose shots to show">
          {[null, ...batters].map((name) => (
            <button
              key={name ?? 'all'}
              type="button"
              aria-pressed={who === name}
              onClick={() => setPicked(name)}
              className={`lean press min-h-11 px-4 font-semibold ${who === name ? 'bg-on text-field' : 'bg-shade text-on'}`}
            >
              <span className="lean-back">{name ? surname(name) : 'Everyone'}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative mx-auto mt-2 aspect-square w-full max-w-[44rem]">
        <svg
          viewBox="-104 -104 208 208"
          role="img"
          aria-label={shown.length === 0 ? 'No scoring shots yet' : summary}
          className="absolute inset-0 size-full overflow-visible"
        >
          <defs>
            <pattern id="mown" width="208" height="26" patternUnits="userSpaceOnUse">
              <rect width="208" height="13" fill="var(--field)" fillOpacity="0.5" />
            </pattern>
          </defs>
          {/* the boards, the mown grass, the rope, the inner circle and the pitch */}
          <circle r={ROPE + 6} fill="var(--away)" />
          <circle r={ROPE + 2} fill="var(--shade)" />
          <circle r={ROPE} fill="url(#mown)" stroke="var(--on)" strokeWidth="1.6" />
          <circle
            r="42"
            fill="none"
            stroke="var(--on)"
            strokeOpacity="0.5"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <rect x="-3.6" y="-16" width="7.2" height="26" fill="var(--sheet)" />
          <path d="M-6-12.5H6M-6 6.5H6" stroke="var(--on)" strokeWidth="0.9" />
          {shown.map((ball) => {
            const [x, y] = endOf(ball);
            const six = ball.runsBat === 6;
            const four = ball.runsBat === 4;
            const colour = six ? 'var(--pop)' : 'var(--on)';
            return (
              <g key={ball.seq}>
                <line
                  x2={x}
                  y2={y}
                  pathLength={1}
                  strokeDasharray={1}
                  stroke={colour}
                  strokeWidth={six ? 3 : four ? 2.4 : 0.9}
                  strokeOpacity={six || four ? 1 : 0.6}
                  className="draw"
                />
                {(six || four) && <circle cx={x} cy={y} r={six ? 4 : 3} fill={colour} />}
              </g>
            );
          })}
        </svg>
        {shown.length === 0 && (
          <p className="absolute inset-x-0 top-1/4 text-center font-semibold">
            No scoring shots yet
          </p>
        )}
      </div>

      <dl className="grid grid-cols-5 gap-1 px-2 pb-6 sm:px-6">
        {RUNS.map((runs) => (
          <div key={runs} className="flex flex-col-reverse items-center">
            <dt className="text-[0.9375rem]">{runs}s</dt>
            <dd className="text-4xl big-narrow">{count(runs)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
