'use client';

import { plural, type Ball } from '@krikbuzz/shared';
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/Badge';
import { Sewn } from '@/components/Sewn';
import { dismissal, groupOvers, type FeedOver } from '@/lib/feed';
import { describeFocus, inFocus } from '@/lib/focus';
import { useMatch, useRetry } from '@/lib/match';
import { inningsKey } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { BallTile, kindOf } from './BallTile';
import { Commentary } from './Commentary';
import { ShotMap } from './Shots';

/** This over and the one before are open; older ones are a row of balls until somebody asks. */
const OPEN = 2;
const FIRST = 6;
const MORE = 20;

/** Every ball, newest first, an over at a time. */
export function Feed() {
  const balls = useMatch((state) => state.balls);
  const focus = useMatch((state) => state.focus);
  const setFocus = useMatch((state) => state.setFocus);
  const card = useMatch((state) => state.cards.at(-1));
  const [count, setCount] = useState(FIRST);
  const overs = useMemo(() => {
    const last = balls.at(-1);
    const isPicked = (ball: Ball) =>
      ball.instance === last?.instance && ball.innings === last.innings && inFocus(ball, focus);
    return groupOvers(focus ? balls.filter(isPicked) : balls);
  }, [balls, focus]);
  return (
    <section aria-labelledby="feed-title">
      <h2 id="feed-title" className="sr-only">
        Ball by ball
      </h2>
      {focus && card && (
        <div className="flex items-center justify-between gap-4 pt-4">
          <p className="title text-xl tabular-nums">{describeFocus(focus, card)}</p>
          <button type="button" onClick={() => setFocus(null)} className="link min-h-11 flex-none">
            Show every ball
          </button>
        </div>
      )}
      {overs.length === 0 && <NoBallsYet />}
      <ol>
        {overs.slice(0, count).map((over, i) => (
          <li key={over.key}>
            {over.ending && <Ending last={over.last} text={over.ending} />}
            <Over over={over} startsOpen={i < OPEN || focus !== null} />
          </li>
        ))}
      </ol>
      {overs.length > count && (
        <button
          type="button"
          className="button button-quiet mt-4 w-full"
          onClick={() => setCount(count + MORE)}
        >
          Older overs
        </button>
      )}
      {overs.length > 0 && (
        <p className="mt-5 text-pretty text-soft">
          Lines marked AI are written by AI from that ball&apos;s data, and checked against it
          before anyone sees them.
        </p>
      )}
    </section>
  );
}

function Over({ over, startsOpen }: { over: FeedOver; startsOpen: boolean }) {
  // null until the fan decides; until then it closes by itself as newer overs arrive
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? startsOpen;
  const { balls, last, runs, wickets, key } = over;
  return (
    <div className="border-b border-line">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`over-${key}`}
          onClick={() => setChosen(!open)}
          className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-2 py-2 text-left"
        >
          <span className="text-lg font-bold">Over {last.over + 1}</span>
          {!open && (
            <span className="flex flex-wrap gap-1 max-sm:order-last max-sm:basis-full max-sm:pb-1">
              {balls.map((ball) => (
                <BallTile key={ball.seq} ball={ball} className="size-7 text-base" />
              ))}
            </span>
          )}
          <span className="ml-auto text-soft">
            {plural(runs, 'run')}
            {wickets > 0 && `, ${wickets} out`}
          </span>
          <CaretDownIcon
            size={16}
            weight="bold"
            aria-hidden
            className={`shrink-0 text-soft transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>
      {open && (
        <ol id={`over-${key}`} className="grid gap-4 pt-1 pb-5">
          {balls.toReversed().map((ball) => (
            <BallRow key={ball.seq} ball={ball} />
          ))}
        </ol>
      )}
    </div>
  );
}

function BallRow({ ball }: { ball: Ball }) {
  const kind = kindOf(ball);
  if (kind === 'wicket') return <Out ball={ball} />;
  if (kind === 'six') return <Six ball={ball} />;
  return (
    <li className="arrive grid grid-cols-[2.75rem_1fr_auto] gap-x-3.5">
      <BallTile ball={ball} className="size-11 text-xl" />
      <Commentary ball={ball} />
      <ShotMap ball={ball} className="mt-0.5 size-10" />
    </li>
  );
}

/** A six is a piece of the batting side's cloth, with the number sewn on and a map of where it went. */
const Six = ({ ball }: { ball: Ball }) => (
  <li className="arrive on-cloth folds moment" data-team={ball.battingTeam}>
    <Sewn text="6" className="text-[5.25rem]" />
    <Commentary ball={ball} />
    <ShotMap ball={ball} className="size-19 self-center" />
  </li>
);

/** A wicket is a piece of the ball, with the word stamped on it in gold like the maker's name. */
function Out({ ball }: { ball: Ball }) {
  const batter = useMatch((state) =>
    state.cards
      .find((card) => card.instance === ball.instance && card.innings === ball.innings)
      ?.batting.find(({ name }) => name === ball.wicket!.playerOut),
  );
  return (
    <li className="arrive on-cloth leather">
      <Commentary ball={ball}>
        <p className="mt-2 flex items-baseline gap-3">
          <span className="stamped num text-[3.25rem]">Out</span>
          {batter && (
            <span className="tabular-nums">
              {batter.runs} from {plural(batter.balls, 'ball')}
            </span>
          )}
        </p>
        <p className="mt-2 mb-1 font-bold">{dismissal(ball)}</p>
      </Commentary>
    </li>
  );
}

/** Between innings and between matches: who needs what, or who won, with three highlights. */
function Ending({ last, text }: { last: Ball; text: string }) {
  const { battingTeam, bowlingTeam, score, instance, innings } = last;
  const highlights = useMatch((state) => state.highlights[inningsKey(instance, innings)]);
  // on the cloth of the side it is about
  const team = text.startsWith(nameOf(bowlingTeam)) ? bowlingTeam : battingTeam;
  return (
    <div
      className="on-cloth folds my-5 grid grid-cols-[1fr_auto] gap-x-5 gap-y-3 rounded-lg p-5 lg:p-7"
      data-team={team}
    >
      <div>
        <p className="title text-[1.75rem] lg:text-4xl">{text}</p>
        <p className="mt-3 text-balance">
          {nameOf(battingTeam)} made {score.runs}/{score.wickets} in {score.overs} overs.
        </p>
      </div>
      <Badge
        team={team}
        className="w-22 lg:row-span-2 lg:w-36"
        sizes="(min-width: 64rem) 9rem, 5.5rem"
      />
      {highlights && (
        <ul className="grid content-start gap-1.5 text-pretty max-lg:col-span-2">
          {highlights.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NoBallsYet() {
  const phase = useMatch((state) => state.connection.phase);
  const started = useMatch((state) => (state.summary?.lastSeq ?? 0) > 0);
  const retry = useRetry();
  if (phase === 'reconnecting' || phase === 'offline') {
    return (
      <div role="status" className="pt-5">
        <p className="font-semibold">Can&apos;t reach the match. Retrying.</p>
        {phase === 'reconnecting' && (
          <button type="button" onClick={retry} className="button mt-4">
            Try now
          </button>
        )}
      </div>
    );
  }
  if (!started && phase === 'live') return <p className="pt-5">First ball coming up</p>;
  return (
    <div aria-hidden className="grid gap-3 pt-5">
      {[13, 44, 13, 13].map((height, i) => (
        <div key={i} className="wait rounded-lg bg-tint" style={{ height: `${height / 4}rem` }} />
      ))}
    </div>
  );
}
