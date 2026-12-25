'use client';

import { openOver, type Ball, type OverId, type Prediction } from '@krikbuzz/shared';
import { useMatch } from '@/lib/match';

const SHOWN = 6;

const same = (a: OverId, b: OverId) => a.innings === b.innings && a.over === b.over;

/** An innings can end before the over somebody called, and then there is nothing to score. */
function pointsText(call: Prediction, last: Ball): string {
  if (call.points) return `+${call.points}`;
  if (call.points === 0) return '0';
  return same(call, last) || same(call, openOver(last)) ? 'Waiting' : 'Not bowled';
}

/** This fan's calls in the current match, newest first. */
export function MyCalls() {
  const mine = useMatch((state) => state.mine);
  const last = useMatch((state) => state.balls.at(-1));
  const calls = mine.filter((p) => p.instance === last?.instance).slice(0, SHOWN);
  if (!last || calls.length === 0) return null;
  return (
    <div className="mt-6">
      <h3 className="font-bold">Your calls this match</h3>
      <ul className="mt-2 grid gap-1 tabular-nums">
        {calls.map((call) => (
          <li key={call.id} className="flex items-baseline justify-between gap-4">
            <span>
              Over {call.over + 1}
              {call.innings === 2 && <span className="text-soft">, 2nd innings</span>}
            </span>
            <span className="ml-auto text-soft">{call.bucket}</span>
            <span
              className={`w-20 text-right font-bold ${call.points ? 'text-good' : 'text-soft'}`}
            >
              {pointsText(call, last)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
