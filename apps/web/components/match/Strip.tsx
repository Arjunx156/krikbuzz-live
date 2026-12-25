'use client';

import {
  BALLS_PER_OVER,
  ballName,
  formatOvers,
  onStrike,
  plural,
  totalRuns,
} from '@krikbuzz/shared';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Shirt } from '@/components/Shirt';
import { currentOver } from '@/lib/feed';
import { sameFocus, type Focus } from '@/lib/focus';
import { useMatch } from '@/lib/match';
import { BallTile } from './BallTile';

/** Who is playing right now, the balls of this over, and the last thing that was said about it. */
export function Strip() {
  return (
    <div className="wrap grid gap-x-12 gap-y-3 pb-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:pb-3 xl:grid-cols-[auto_auto_minmax(0,1fr)]">
      <Players />
      {/* level with the names, under the edge of the cloth */}
      <div className="grid min-w-0 content-center gap-3 lg:pt-(--lap) xl:contents">
        <ThisOver />
        <Latest />
      </div>
    </div>
  );
}

function Players() {
  const last = useMatch((state) => state.balls.at(-1));
  const card = useMatch((state) => state.cards.at(-1));
  if (!last || !card) return <div aria-hidden className="players min-h-(--shirt)" />;
  const facing = onStrike(last);
  // always in the order they came in, so nobody swaps places when they run one
  const batters = card.batting.filter(
    ({ name, out }) => !out && (name === last.batter || name === last.nonStriker),
  );
  const bowler = card.bowling.find(({ name }) => name === last.bowler)!;
  return (
    <div className="players">
      {[0, 1].map((i) => {
        const batter = batters[i];
        if (!batter) {
          return (
            <p
              key={i}
              className="self-end pb-1 text-center text-[0.9375rem] leading-tight text-balance text-soft"
            >
              New batter coming in
            </p>
          );
        }
        const { name, runs, balls } = batter;
        return (
          <Player
            key={i}
            team={card.battingTeam}
            name={name}
            pick={{ batter: name }}
            figure={runs}
            small={`off ${plural(balls, 'ball')}`}
          >
            {name === facing && (
              <>
                <CricketIcon size={18} weight="fill" aria-hidden className="flex-none text-text" />
                <span className="sr-only">, on strike</span>
              </>
            )}
          </Player>
        );
      })}
      <Player
        team={card.bowlingTeam}
        name={bowler.name}
        pick={{ bowler: bowler.name }}
        figure={`${bowler.wickets}/${bowler.runs}`}
        small={`in ${formatOvers(bowler.legalBalls)} overs`}
      />
    </div>
  );
}

/** A tap on a player leaves only their shots on the ground. Another tap brings the rest back. */
function Player(props: {
  team: string;
  name: string;
  pick: Focus;
  figure: string | number;
  small: string;
  children?: ReactNode;
}) {
  const { team, name, pick, figure, small, children } = props;
  const picked = useMatch((state) => sameFocus(state.focus, pick));
  const setFocus = useMatch((state) => state.setFocus);
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={() => setFocus(picked ? null : pick)}
      className="player"
    >
      <Shirt team={team} name={name} figure={figure} />
      <span className="player-name block truncate leading-5 font-semibold max-lg:text-sm">
        {name}
      </span>
      <span className="flex items-center justify-center gap-1.5 text-sm text-soft lg:text-[0.9375rem]">
        <span className="sr-only">{figure} </span>
        {small}
        {children}
      </span>
    </button>
  );
}

/** The balls of this over, with empty places for the ones to come. */
function ThisOver() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const runs = plural(
    balls.reduce((sum, ball) => sum + totalRuns(ball), 0),
    'run',
  );
  const left = Math.max(0, BALLS_PER_OVER - balls.filter((ball) => ball.isLegal).length);
  const size = 'aspect-square w-full text-2xl lg:text-[1.625rem]';
  return (
    <div className="flex items-center justify-between gap-3 xl:flex-col xl:self-end">
      {/* wides and no-balls make an over longer; the balls get smaller so the row never grows */}
      <ol
        aria-label={`This over, ${runs} so far`}
        className="grid h-10 min-w-0 flex-1 items-center gap-2 [--ball:2.5rem] lg:h-12 lg:gap-2.5 lg:[--ball:3rem] xl:w-85 xl:flex-none"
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
      {balls[0] && (
        <p aria-hidden className="text-right whitespace-nowrap xl:text-center">
          <span className="block leading-5 font-semibold max-lg:text-sm">
            Over {balls[0].over + 1}
          </span>
          <span className="block text-sm text-soft tabular-nums lg:text-[0.9375rem]">{runs}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The newest thing that was said. An AI's line comes a few seconds after its ball, when the next one
 * may have been bowled already, so it says which ball it is about.
 */
function Latest() {
  const ball = useMatch((state) => state.balls.findLast(({ commentary }) => commentary !== null));
  return (
    <p
      key={ball?.seq}
      className="arrive line-clamp-2 h-[2lh] text-pretty xl:mt-(--lap) xl:line-clamp-3 xl:h-auto xl:self-center xl:text-xl"
    >
      {ball && <b className="mr-1.5 tabular-nums">{ballName(ball)}</b>}
      {ball?.commentary}
    </p>
  );
}
