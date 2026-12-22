'use client';

import { formatOvers, type BatterLine } from '@krikbuzz/shared';
import { LazyPortrait } from '@/components/LazyPortrait';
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
              data-team={last.battingTeam}
              className={`min-h-44 overflow-hidden px-4 pt-4 pb-3 sm:px-6 ${strikes ? 'weave bg-field text-on' : 'relative bg-tint text-ink'}`}
            >
              <LazyPortrait
                role="batter"
                team={last.battingTeam}
                name={batter.name}
                from={0.98}
                to={1.92}
                className="slam absolute -right-2 bottom-0 h-32 w-28 sm:right-0 sm:h-36 sm:w-32"
              />
              <p className="text-[0.9375rem]">{strikes ? 'On strike' : 'Other end'}</p>
              <p className="truncate font-semibold">{surname(batter.name)}</p>
              <p className="relative mt-3 w-max">
                <span className="block text-[4.25rem] big-narrow">{batter.runs}</span>
                <span className="mt-1 block">
                  off {batter.balls}
                  <span className="sr-only"> balls</span>
                </span>
              </p>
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
        <div className="relative flex min-h-28 items-end justify-between gap-4 overflow-hidden bg-away py-4 pr-28 pl-4 text-on-away max-[350px]:pr-4 sm:pr-36 sm:pl-6">
          <LazyPortrait
            key={bowler.name}
            role="bowler"
            team={last.bowlingTeam}
            name={bowler.name}
            from={1.12}
            to={1.92}
            className="slam absolute -right-2 bottom-0 h-28 w-28 max-[350px]:hidden sm:right-0 sm:w-32"
          />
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
