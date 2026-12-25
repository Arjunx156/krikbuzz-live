'use client';

import { ballName, plural, type Ball } from '@krikbuzz/shared';
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown';
import { useMemo, useState } from 'react';
import { dismissal, groupOvers, outcome, whoToWhom, type FeedOver } from '@/lib/feed';
import { Flag } from '@/components/Flag';
import { useMatch, useRetry } from '@/lib/match';
import { landing } from '@/lib/shots';
import { inningsKey } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { BallTile } from './BallTile';
import { ShotMap } from './Shots';

/** This over and the one before are open; older ones are a row of balls until somebody asks. */
const OPEN = 2;
const FIRST = 6;
const MORE = 20;

/** Every ball, newest first, an over at a time. */
export function Feed() {
  const balls = useMatch((state) => state.balls);
  const overs = useMemo(() => groupOvers(balls), [balls]);
  const [count, setCount] = useState(FIRST);
  return (
    <section aria-labelledby="feed-title">
      <h2 id="feed-title" className="title text-[1.75rem] lg:text-4xl">
        Ball by ball
      </h2>
      {overs.length === 0 && <NoBallsYet />}
      <ol className="mt-4">
        {overs.slice(0, count).map((over, i) => (
          <li key={over.key}>
            {over.ending && <Ending over={over} />}
            <Over over={over} startsOpen={i < OPEN} />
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
    </section>
  );
}

function Over({ over, startsOpen }: { over: FeedOver; startsOpen: boolean }) {
  // null until the fan decides; until then it closes by itself as newer overs arrive
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? startsOpen;
  const { balls, last, runs, wickets, key } = over;
  return (
    <div className="border-t border-line">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`over-${key}`}
          onClick={() => setChosen(!open)}
          className="flex min-h-15 w-full flex-wrap items-center gap-x-4 gap-y-2 py-2 text-left"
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
        <ol id={`over-${key}`} className="grid gap-2 pb-5">
          {balls.toReversed().map((ball) => (
            <BallRow key={ball.seq} ball={ball} />
          ))}
        </ol>
      )}
    </div>
  );
}

function BallRow({ ball }: { ball: Ball }) {
  if (ball.wicket) return <Moment ball={ball} kind="wicket" />;
  if (ball.runsBat === 6) return <Moment ball={ball} kind="six" />;
  if (ball.runsBat === 4) return <Moment ball={ball} kind="four" />;
  return (
    <li className="arrive grid grid-cols-[2.75rem_1fr] gap-x-3 py-1">
      <BallTile ball={ball} className="size-11 text-xl" />
      <div className="min-w-0 self-center">
        <p>
          <span className="mr-2 text-soft">{ballName(ball)}</span>
          {whoToWhom(ball)}, <b className="font-semibold">{outcome(ball)}</b>
        </p>
        <Commentary ball={ball} className="text-soft" />
      </div>
    </li>
  );
}

/** Arrives a moment after its ball, into a line kept free for it. Lines a model wrote say so. */
function Commentary({ ball, className }: { ball: Ball; className: string }) {
  const { commentary, commentarySource } = ball;
  if (!commentary) return <p aria-hidden className={`h-lh ${className}`} />;
  return (
    <p className={`arrive text-pretty ${className}`}>
      {commentary}
      {commentarySource === 'llm' && (
        <abbr
          title="Written by AI from this ball's data only"
          className="ml-2 rounded border border-current px-1 align-middle text-xs font-semibold no-underline opacity-80"
        >
          AI
        </abbr>
      )}
    </p>
  );
}

const BIG = { four: 'Four', six: 'Six', wicket: 'Out' };

/** A four, a six or a wicket gets a colour of its own, and a map of where the ball went. */
function Moment({ ball, kind }: { ball: Ball; kind: 'four' | 'six' | 'wicket' }) {
  const { wicket, batter, shot, runsBat } = ball;
  return (
    <li className="arrive moment flex items-center gap-4 p-4" data-kind={kind}>
      <div className="min-w-0 flex-1">
        <p className="num text-[3.5rem]">
          {BIG[kind]}
          {ball.extra && <span className="sr-only">, off a no-ball</span>}
        </p>
        <p className="mt-2.5">
          <span className="mr-2">{ballName(ball)}</span>
          <b>{wicket ? dismissal(ball) : batter}</b>
        </p>
        <Commentary ball={ball} className="" />
      </div>
      {!wicket && shot && (
        <ShotMap {...landing(shot, runsBat)} className="size-22 self-start sm:size-26" />
      )}
    </li>
  );
}

/** Between innings and between matches: who needs what, or who won, with three highlights. */
function Ending({ over: { last, ending } }: { over: FeedOver }) {
  const { battingTeam, score, instance, innings } = last;
  const highlights = useMatch((state) => state.highlights[inningsKey(instance, innings)]);
  return (
    <div className="on-grass shade mb-5 rounded-lg p-5 pt-6 lg:p-7">
      <p className="painted text-[3.25rem] lg:text-6xl">{ending}</p>
      <p className="mt-4 flex items-start gap-2.5">
        <Flag team={battingTeam} className="mt-1 h-4" />
        <span className="text-balance">
          {nameOf(battingTeam)} made {score.runs}/{score.wickets} in {score.overs} overs.
        </span>
      </p>
      {highlights && (
        <ul className="mt-3 grid gap-1.5 text-pretty text-soft">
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
      <div role="status" className="mt-4 border-t border-line pt-5">
        <p className="font-semibold">Can&apos;t reach the match. Retrying.</p>
        {phase === 'reconnecting' && (
          <button type="button" onClick={retry} className="button mt-4">
            Try now
          </button>
        )}
      </div>
    );
  }
  if (!started && phase === 'live') {
    return <p className="mt-4 border-t border-line pt-5">First ball coming up</p>;
  }
  return (
    <div aria-hidden className="mt-4 grid gap-3">
      {[60, 44, 13, 13].map((height, i) => (
        <div key={i} className="wait rounded-lg bg-tint" style={{ height: `${height / 4}rem` }} />
      ))}
    </div>
  );
}
