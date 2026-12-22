'use client';

import { formatOvers, type BatterLine } from '@krikbuzz/shared';
import { onStrike } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { surname } from '@/lib/overs';
import { useSwap } from '@/lib/useSwap';

/** The two at the wicket and the one bowling to them. The batters swap sides when they cross. */
export function Crease() {
  const last = useMatch((state) => state.balls.at(-1));
  const card = useMatch((state) => state.cards.at(-1));
  const facing = last ? onStrike(last) : null;
  const pair = [last?.batter, last?.nonStriker]
    .map((name) => card?.batting.find((batter) => batter.name === name && !batter.out))
    .filter((batter): batter is BatterLine => batter !== undefined)
    .sort((a, b) => Number(b.name === facing) - Number(a.name === facing));
  const bowler = card?.bowling.find((line) => line.name === last?.bowler);
  const list = useSwap(pair.map((batter) => batter.name).join());

  if (!last || !card) return <div aria-hidden className="wait h-56 bg-tint" />;
  return (
    <section aria-labelledby="crease-title" className="overflow-hidden">
      <h2 id="crease-title" className="sr-only">
        In the middle
      </h2>
      <ul ref={list} className="grid grid-cols-2">
        {pair.map((batter) => {
          const strikes = batter.name === facing;
          return (
            <li
              key={batter.name}
              data-key={batter.name}
              className={`relative px-4 pt-5 pb-4 sm:px-6 ${strikes ? 'bg-ink text-sheet' : 'bg-tint text-ink'}`}
            >
              <p className="truncate font-semibold">{surname(batter.name)}</p>
              <p className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[4.25rem] big-narrow">{batter.runs}</span>
                <span>
                  off {batter.balls}
                  <span className="sr-only"> balls</span>
                </span>
              </p>
              <p className="mt-1 text-[0.9375rem]">{strikes ? 'On strike' : 'Other end'}</p>
            </li>
          );
        })}
        {pair.length === 1 && (
          <li data-key="next" className="grid content-center bg-tint px-4 py-5 sm:px-6">
            <p className="font-semibold">New batter in</p>
          </li>
        )}
      </ul>
      {bowler && (
        <div className="flex items-end justify-between gap-4 bg-away px-4 py-4 text-on-away sm:px-6">
          <p>
            <span className="block text-[0.9375rem]">Bowling</span>
            <span className="font-semibold">{surname(bowler.name)}</span>
          </p>
          <p className="text-right">
            <span className="block text-4xl big-narrow">
              {bowler.wickets} for {bowler.runs}
            </span>
            <span className="mt-1 block text-[0.9375rem]">
              {formatOvers(bowler.legalBalls)} of 4 overs
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
