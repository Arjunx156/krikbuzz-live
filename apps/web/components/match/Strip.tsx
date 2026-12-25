'use client';

import { BALLS_PER_OVER, formatOvers, onStrike, plural, totalRuns } from '@krikbuzz/shared';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { currentOver, surname } from '@/lib/feed';
import { sameFocus, type Focus } from '@/lib/focus';
import { useMatch } from '@/lib/match';
import { BallTile } from './BallTile';

/** Who is playing right now, the balls of this over, and the last thing that was said about it. */
export function Strip() {
  return (
    <div className="wrap grid gap-x-14 gap-y-2.5 pt-3 pb-4 lg:min-h-(--strip) lg:grid-cols-2 lg:items-center lg:py-2 xl:grid-cols-[1.2fr_18.125rem_1fr]">
      <Players />
      <div className="grid min-w-0 gap-2.5 xl:contents">
        <ThisOver />
        <Latest />
      </div>
    </div>
  );
}

function Players() {
  const last = useMatch((state) => state.balls.at(-1));
  const card = useMatch((state) => state.cards.at(-1));
  if (!last || !card) {
    return <div aria-hidden className="wait h-12 rounded-lg bg-tint lg:h-18" />;
  }
  const facing = onStrike(last);
  // always in the order they came in, so nobody swaps places when they run one
  const batters = card.batting.filter(
    ({ name, out }) => !out && (name === last.batter || name === last.nonStriker),
  );
  const bowler = card.bowling.find(({ name }) => name === last.bowler)!;
  return (
    <div className="grid grid-cols-3 gap-x-3 lg:gap-x-6">
      {[0, 1].map((i) => {
        const batter = batters[i];
        if (!batter) {
          return (
            <p key={i} className="self-center text-[0.9375rem] leading-5 text-soft lg:text-base">
              New batter coming in
            </p>
          );
        }
        const { name, runs, balls } = batter;
        return (
          <Player key={i} name={name} pick={{ batter: name }} figure={runs} small={`off ${balls}`}>
            {name === facing && (
              <>
                <CricketIcon size={17} weight="fill" aria-hidden className="flex-none" />
                <span className="sr-only">, on strike</span>
              </>
            )}
          </Player>
        );
      })}
      <Player
        name={bowler.name}
        pick={{ bowler: bowler.name }}
        figure={`${bowler.wickets}/${bowler.runs}`}
        small={`in ${formatOvers(bowler.legalBalls)}`}
      />
    </div>
  );
}

/** A tap on a player leaves only their shots on the ground. Another tap brings the rest back. */
function Player(props: {
  name: string;
  pick: Focus;
  figure: string | number;
  small: string;
  children?: ReactNode;
}) {
  const picked = useMatch((state) => sameFocus(state.focus, props.pick));
  const setFocus = useMatch((state) => state.setFocus);
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={() => setFocus(picked ? null : props.pick)}
      className="player press min-w-0 text-left"
    >
      <span className="flex items-center gap-1.5 text-[0.9375rem] leading-5 font-semibold lg:text-lg">
        <span className="truncate">{surname(props.name)}</span>
        {props.children}
      </span>
      <span className="mt-0.5 flex items-baseline gap-x-1.5 whitespace-nowrap lg:mt-1 lg:gap-x-2">
        <span className="num text-[1.75rem] lg:text-[3rem]">{props.figure}</span>
        <span className="text-sm text-soft lg:text-base">{props.small}</span>
      </span>
    </button>
  );
}

/** The balls of this over, with empty places for the ones to come. */
function ThisOver() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  const left = Math.max(0, BALLS_PER_OVER - balls.filter((ball) => ball.isLegal).length);
  const size = 'aspect-square w-full text-xl lg:text-[1.375rem]';
  return (
    // wides and no-balls make an over longer; the balls get smaller so the row never grows
    <ol
      aria-label={`This over, ${plural(runs, 'run')} so far`}
      className="grid h-9 items-center gap-2 [--ball:2.25rem] lg:h-10 lg:gap-2.5 lg:[--ball:2.5rem]"
      style={{ gridTemplateColumns: `repeat(${balls.length + left}, minmax(0, var(--ball)))` }}
    >
      {balls.map((ball) => (
        <li key={ball.seq} className="drop">
          <BallTile ball={ball} className={size} />
        </li>
      ))}
      {Array.from({ length: left }, (_, i) => (
        // numbered from the first ball, so a slot stays put when a ball lands in the one before it
        <li
          key={`slot-${balls.length + i}`}
          aria-hidden
          className={`ball ${size}`}
          data-kind="empty"
        />
      ))}
    </ol>
  );
}

/** The newest thing that was said. An AI's line comes a few seconds after its ball. */
function Latest() {
  const line = useMatch(
    (state) => state.balls.findLast(({ commentary }) => commentary !== null)?.commentary,
  );
  return (
    <p
      key={line}
      className="arrive line-clamp-2 h-[2lh] text-pretty xl:line-clamp-3 xl:h-auto xl:text-lg"
    >
      {line}
    </p>
  );
}
