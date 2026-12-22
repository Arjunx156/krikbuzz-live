'use client';

import { BALLS_PER_OVER, formatOvers, plural, totalRuns } from '@krikbuzz/shared';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { currentOver, onStrike, outcome, surname, whoToWhom } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { BallTile } from './BallTile';

/**
 * What is happening this minute, on one bar like a broadcast has: the two batters, the balls of
 * this over, and the bowler. On a phone the over goes on top and the three people under it.
 */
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
    <div className="strap grid grid-cols-3 gap-x-3 p-4 lg:grid-cols-[1fr_1fr_auto_1fr] lg:items-center lg:gap-x-8 lg:px-8 lg:py-5">
      <ThisOver />
      {batters ? (
        [0, 1].map((i) => {
          const batter = batters[i];
          if (!batter) {
            return (
              <p key={i} className="text-sm text-soft lg:order-1">
                New batter coming in
              </p>
            );
          }
          const { name, runs, balls } = batter;
          return (
            <Person key={i} name={name} figure={runs} small={plural(balls, 'ball')}>
              {name === facing && (
                <>
                  <CricketIcon
                    size={16}
                    weight="fill"
                    aria-hidden
                    className="flex-none text-accent"
                  />
                  <span className="sr-only">, on strike</span>
                </>
              )}
            </Person>
          );
        })
      ) : (
        <div aria-hidden className="wait col-span-3 h-19 rounded-xl bg-raised lg:col-span-1" />
      )}
      {bowler && (
        <Person
          last
          name={bowler.name}
          figure={`${bowler.wickets}-${bowler.runs}`}
          small={`${formatOvers(bowler.legalBalls)} overs`}
        />
      )}
    </div>
  );
}

/** The balls of this over, with empty places for the ones to come. */
function ThisOver() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const last = balls.at(-1);
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  const left = Math.max(0, BALLS_PER_OVER - balls.filter((ball) => ball.isLegal).length);
  const size = 'aspect-square w-full text-2xl lg:text-[1.75rem]';
  const big = last && (last.wicket || last.runsBat >= 4);
  return (
    <section
      aria-labelledby="over-title"
      className="col-span-3 mb-3 border-b border-line pb-3 lg:order-2 lg:col-span-1 lg:mb-0 lg:w-112 lg:border-x lg:border-b-0 lg:px-8 lg:pb-0 xl:w-136"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="over-title" className="font-bold">
          This over
        </h2>
        <span className="text-soft tabular-nums">{last ? plural(runs, 'run') : ''}</span>
      </div>
      {/* wides and no-balls make an over longer; the balls get smaller so the bar never grows */}
      <ol
        className="mt-2 grid h-14 items-center gap-1.5 [--ball:3.5rem] lg:h-16 lg:gap-2.5 lg:[--ball:4rem]"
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
      <p className="mt-2 flex h-7 items-baseline gap-2 truncate">
        {last && (
          <>
            <span className="text-soft">{whoToWhom(last)}</span>
            <span
              className={
                big ? `title text-xl ${last.wicket ? 'text-out' : 'text-accent'}` : 'font-bold'
              }
            >
              {outcome(last)}
            </span>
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
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${props.last ? 'lg:order-3' : 'lg:order-1'}`}>
      <p className="flex items-center gap-1.5 font-semibold lg:text-lg">
        <span className="truncate">{surname(props.name)}</span>
        {props.children}
      </p>
      <p className="mt-1 num text-[2.1rem] lg:text-5xl">{props.figure}</p>
      <p className="mt-0.5 text-sm text-soft tabular-nums lg:text-base">{props.small}</p>
    </div>
  );
}
