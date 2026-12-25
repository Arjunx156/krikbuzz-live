'use client';

import { openOver, type Ball, type OverId, type Prediction } from '@krikbuzz/shared';
import { useMatch } from '@/lib/match';

const SHOWN = 6;

const same = (a: OverId, b: OverId) => a.innings === b.innings && a.over === b.over;

/** An innings can end before the over somebody predicted, and then there is nothing to score. */
function pointsText(call: Prediction, last: Ball): string {
  if (call.points) return `+${call.points}`;
  if (call.points === 0) return '0';
  return same(call, last) || same(call, openOver(last)) ? 'Waiting' : 'Not bowled';
}

/** What this fan has predicted in the current match, newest first. */
export function MyCalls() {
  const mine = useMatch((state) => state.mine);
  const last = useMatch((state) => state.balls.at(-1));
  const calls = mine.filter((p) => p.instance === last?.instance).slice(0, SHOWN);
  if (!last || calls.length === 0) return null;
  return (
    <section aria-labelledby="calls-title" className="xl:col-span-2">
      <h3 id="calls-title" className="title text-xl">
        Your predictions this match
      </h3>
      <ul className="mt-3 grid grid-cols-3 gap-2 xl:grid-cols-6">
        {calls.map((call) => (
          <li key={call.id} className="rounded-lg bg-tint px-3 py-2.5">
            <p className="text-sm text-soft">
              Over {call.over + 1}
              {call.innings === 2 && <span className="sr-only"> of the 2nd innings</span>}
            </p>
            <p className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="num text-2xl">{call.bucket}</span>
              <span className={call.points ? 'font-bold' : 'text-sm text-soft'}>
                {pointsText(call, last)}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
