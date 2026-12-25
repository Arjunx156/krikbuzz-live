'use client';

import { BALLS_PER_OVER, formatOvers, totalRuns } from '@krikbuzz/shared';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { currentOver, onStrike, outcome, surname, whoToWhom } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { BallTile } from './BallTile';

/** What is happening this minute: the two batters, the balls of this over, and the bowler. */
export function NowCard() {
  const last = useMatch((state) => state.balls.at(-1));
  const card = useMatch((state) => state.cards.at(-1));
  const facing = last && onStrike(last);
  // always in the order they came in, so nobody swaps places when they run one
  const batters = card?.batting.filter(
    ({ name, out }) => !out && (name === last?.batter || name === last?.nonStriker),
  );
  const bowler = card?.bowling.find((line) => line.name === last?.bowler);
  return (
    <div className="grid gap-x-16 gap-y-6 py-6 lg:grid-cols-[1fr_auto] lg:py-8">
      <ThisOver />
      <div className="grid grid-cols-3 content-start gap-x-4 lg:order-first lg:gap-x-10">
        {batters ? (
          [0, 1].map((i) => {
            const batter = batters[i];
            if (!batter) {
              return (
                <p key={i} className="text-soft">
                  New batter coming in
                </p>
              );
            }
            const { name, runs, balls } = batter;
            return (
              <Person key={i} name={name} figure={runs} small={`off ${balls}`}>
                {name === facing && (
                  <>
                    <CricketIcon size={18} weight="fill" aria-hidden className="flex-none" />
                    <span className="sr-only">, on strike</span>
                  </>
                )}
              </Person>
            );
          })
        ) : (
          <div aria-hidden className="wait col-span-3 h-22 rounded-lg bg-tint" />
        )}
        {bowler && (
          <Person
            name={bowler.name}
            figure={`${bowler.wickets}/${bowler.runs}`}
            small={`in ${formatOvers(bowler.legalBalls)}`}
          />
        )}
      </div>
    </div>
  );
}

/** The balls of this over, with empty places for the ones to come. */
function ThisOver() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const last = balls.at(-1);
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  const left = Math.max(0, BALLS_PER_OVER - balls.filter((ball) => ball.isLegal).length);
  const size = 'aspect-square w-full text-[1.375rem] lg:text-2xl';
  return (
    <section aria-labelledby="over-title" className="lg:w-104">
      <h2 id="over-title" className="flex items-baseline gap-2 font-semibold">
        This over
        {last && (
          <span className="font-normal text-soft">
            {runs} from {balls.length}
          </span>
        )}
      </h2>
      {/* wides and no-balls make an over longer; the balls get smaller so the row never grows */}
      <ol
        className="mt-2.5 grid h-13 items-center gap-2 [--ball:3.25rem] lg:h-14 lg:gap-3 lg:[--ball:3.5rem]"
        style={{ gridTemplateColumns: `repeat(${balls.length + left}, minmax(0, var(--ball)))` }}
      >
        {balls.map((ball) => (
          <li key={ball.seq} className="drop">
            <BallTile ball={ball} className={size} />
          </li>
        ))}
        {Array.from({ length: left }, (_, i) => (
          // numbered from the first ball, so a slot stays where it is when a ball lands in the one before
          <li
            key={`slot-${balls.length + i}`}
            aria-hidden
            className={`ball ${size}`}
            data-kind="empty"
          />
        ))}
      </ol>
      <p className="mt-2 h-6 truncate">
        {last && (
          <>
            {whoToWhom(last)}, <b className="font-bold">{outcome(last)}</b>
          </>
        )}
      </p>
    </section>
  );
}

function Person(props: {
  name: string;
  figure: string | number;
  small: string;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 font-semibold lg:text-lg">
        <span className="truncate">{surname(props.name)}</span>
        {props.children}
      </p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
        <span className="num text-[2.75rem] lg:text-[4.25rem]">{props.figure}</span>
        <span className="text-soft lg:text-lg">{props.small}</span>
      </p>
    </div>
  );
}
