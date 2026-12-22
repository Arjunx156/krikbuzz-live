'use client';

import { BALLS_PER_OVER, formatOvers, plural, totalRuns } from '@krikbuzz/shared';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { currentOver, onStrike, outcome, surname, whoToWhom } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { BallTile } from './BallTile';

/** What is happening this minute: the balls of this over, and the three people in it. */
export function NowCard() {
  return (
    <div className="world panel-box p-4 text-text lg:p-5">
      <ThisOver />
      <InTheMiddle />
    </div>
  );
}

/** The balls of this over, with empty places for the ones to come. */
function ThisOver() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const last = balls.at(-1);
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  const left = Math.max(0, BALLS_PER_OVER - balls.filter((ball) => ball.isLegal).length);
  const size = 'aspect-square w-full text-xl';
  return (
    <section aria-labelledby="over-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="over-title" className="font-bold">
          This over
        </h2>
        <span className="text-soft tabular-nums">{last ? plural(runs, 'run') : ''}</span>
      </div>
      {/* wides and no-balls make an over longer; the tiles get smaller so the card never grows */}
      <ol
        className="mt-2.5 grid h-13 items-center gap-1.5"
        style={{ gridTemplateColumns: `repeat(${balls.length + left}, minmax(0, 3.25rem))` }}
      >
        {balls.map((ball) => (
          <li key={ball.seq} className="arrive">
            <BallTile ball={ball} className={size} />
          </li>
        ))}
        {Array.from({ length: left }, (_, i) => (
          // numbered from the first ball, so a slot stays where it is when a ball lands in the one before
          <li
            key={`slot-${balls.length + i}`}
            aria-hidden
            className={`tile ${size}`}
            data-kind="empty"
          />
        ))}
      </ol>
      <p className="mt-2.5 min-h-6">
        {last && (
          <>
            <span className="text-soft">{whoToWhom(last)},</span>{' '}
            <span className="font-bold">{outcome(last)}</span>
          </>
        )}
      </p>
    </section>
  );
}

/** The two batters, always in the order they came in, and whoever is bowling to them. */
function InTheMiddle() {
  const last = useMatch((state) => state.balls.at(-1));
  const card = useMatch((state) => state.cards.at(-1));
  if (!last || !card) return <div aria-hidden className="wait mt-3 h-21 rounded-xl bg-raised" />;
  const facing = onStrike(last);
  const batters = card.batting.filter(
    ({ name, out }) => !out && (name === last.batter || name === last.nonStriker),
  );
  const bowler = card.bowling.find((line) => line.name === last.bowler);
  return (
    <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3">
      {batters.map(({ name, runs, balls }) => (
        <Person key={name} name={name} figure={runs} small={plural(balls, 'ball')}>
          {name === facing && (
            <>
              <CricketIcon size={16} weight="fill" aria-hidden className="flex-none text-team" />
              <span className="sr-only">, on strike</span>
            </>
          )}
        </Person>
      ))}
      {batters.length === 1 && <div className="text-sm text-soft">New batter coming in</div>}
      {bowler && (
        <Person
          name={bowler.name}
          figure={`${bowler.wickets}-${bowler.runs}`}
          small={`${formatOvers(bowler.legalBalls)} overs`}
        />
      )}
    </dl>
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
      <dt className="flex items-center gap-1 text-[0.9375rem]">
        <span className="truncate">{surname(props.name)}</span>
        {props.children}
      </dt>
      <dd>
        <span className="num text-[1.75rem]">{props.figure}</span>
        <span className="block text-sm text-soft tabular-nums">{props.small}</span>
      </dd>
    </div>
  );
}
