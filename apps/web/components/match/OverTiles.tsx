'use client';

import { BALLS_PER_OVER, type Ball } from '@krikbuzz/shared';
import { useShallow } from 'zustand/react/shallow';
import { beadText, currentOver, outcome, plural } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { totalOf } from '@/lib/overs';

/** The colours of an event. The same everywhere: log, tiles and charts. */
export function toneOf(ball: Ball): string {
  if (ball.wicket) return 'bg-away text-on-away';
  if (ball.runsBat === 6) return 'bg-pop text-on-pop';
  if (ball.runsBat === 4) return 'bg-field text-on';
  return 'bg-tint text-ink';
}

/** This over as leaning tiles, edge to edge. Each new ball is slapped down on top. */
export function OverTiles() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const legal = balls.filter((ball) => ball.isLegal).length;
  // until the balls arrive, the server's summary knows which over it is
  const bowledSoFar = useMatch((state) => state.summary?.score.legalBalls ?? 0);
  const over = (balls.at(-1)?.over ?? Math.floor(bowledSoFar / BALLS_PER_OVER)) + 1;
  const runs = totalOf(balls);

  return (
    <section aria-labelledby="over-title" className="overflow-hidden pt-5">
      <div className="flex items-baseline justify-between px-4 pb-3 sm:px-6">
        <h2 id="over-title" className="heading">
          Over {over}
        </h2>
        <p className="text-2xl big-narrow">{balls.length > 0 && plural(runs, 'run')}</p>
      </div>
      {/* wider than the screen on both sides, so the lean never shows a gap */}
      <ol className="-mx-3 flex h-[4.75rem] gap-1">
        {balls.map((ball) => (
          <li key={ball.seq} className={`lean min-w-0 flex-1 first:pl-3 last:pr-3 ${toneOf(ball)}`}>
            <span className="lean-back grid! size-full place-items-center text-3xl big-narrow">
              <span aria-hidden className={`slap ${beadText(ball).length > 2 ? 'text-xl' : ''}`}>
                {beadText(ball)}
              </span>
              <span className="sr-only">{outcome(ball)}</span>
            </span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, BALLS_PER_OVER - legal) }, (_, i) => (
          <li
            key={`left-${i}`}
            aria-hidden
            className="lean min-w-0 flex-1 bg-tint opacity-45 last:pr-3"
          />
        ))}
      </ol>
    </section>
  );
}
