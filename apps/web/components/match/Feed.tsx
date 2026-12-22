'use client';

import { plural, type Ball } from '@krikbuzz/shared';
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown';
import { useMemo, useState } from 'react';
import { dismissal, groupOvers, outcome, whoToWhom, type FeedOver } from '@/lib/feed';
import { Crest } from '@/components/Crest';
import { useMatch, useRetry } from '@/lib/match';
import { inningsKey } from '@/lib/store';
import { nameOf, worldOf } from '@/lib/teams';
import { BallTile } from './BallTile';

/** This over and the one before are open; older ones are a row of balls until somebody asks. */
const OPEN = 2;
const FIRST = 8;
const MORE = 20;

/** Every ball, newest first, an over at a time. */
export function Feed() {
  const balls = useMatch((state) => state.balls);
  const overs = useMemo(() => groupOvers(balls), [balls]);
  const [count, setCount] = useState(FIRST);
  return (
    <section aria-labelledby="feed-title">
      <h2 id="feed-title" className="title text-2xl lg:text-3xl">
        Ball by ball
      </h2>
      {overs.length === 0 && <NoBallsYet />}
      <ol className="mt-4 grid gap-3">
        {overs.slice(0, count).map((over, i) => (
          <li key={over.key} className="grid gap-3">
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
    <div className="panel-box">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`over-${key}`}
          onClick={() => setChosen(!open)}
          className="flex min-h-13 w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-left"
        >
          <span className="font-bold">Over {last.over + 1}</span>
          {!open && (
            <span className="flex flex-wrap gap-1">
              {balls.map((ball) => (
                <BallTile key={ball.seq} ball={ball} className="size-7 rounded-md! text-sm" />
              ))}
            </span>
          )}
          <span className="ml-auto text-soft tabular-nums">
            {plural(runs, 'run')}
            {wickets > 0 && <span className="text-out">, {wickets} out</span>}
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
        <ol id={`over-${key}`} className="grid gap-0.5 px-4 pb-3">
          {balls.toReversed().map((ball) => (
            <BallRow key={ball.seq} ball={ball} />
          ))}
        </ol>
      )}
    </div>
  );
}

function BallRow({ ball }: { ball: Ball }) {
  const kind = ball.wicket
    ? 'wicket'
    : ball.runsBat === 6
      ? 'six'
      : ball.runsBat === 4
        ? 'four'
        : null;
  if (kind) return <Moment ball={ball} kind={kind} />;
  return (
    <li className="arrive flex gap-3.5 py-2">
      <BallTile ball={ball} className="size-10 text-lg" />
      <div className="min-w-0 flex-1 self-center">
        <p>
          {whoToWhom(ball)}, <span className="font-semibold">{outcome(ball)}</span>
        </p>
        <Commentary ball={ball} className="text-soft" />
      </div>
      <span className="mt-2 self-start text-sm text-soft tabular-nums">{ball.display}</span>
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

/** A four, a six or a wicket, in the colours of whoever it was good for. */
function Moment({ ball, kind }: { ball: Ball; kind: 'four' | 'six' | 'wicket' }) {
  const { wicket, battingTeam, bowlingTeam, batter, display } = ball;
  return (
    <li
      className="arrive moment on-field my-1"
      data-kind={kind}
      style={worldOf(wicket ? bowlingTeam : battingTeam)}
    >
      <Crest
        team={wicket ? bowlingTeam : battingTeam}
        className="watermark -top-6 -right-4 size-36 opacity-15!"
      />
      <div className="flex items-baseline justify-between gap-4">
        <p className="title text-3xl">{wicket ? 'OUT' : outcome(ball)}</p>
        <span className="text-sm tabular-nums">{display}</span>
      </div>
      <p className="mt-0.5 font-semibold">{wicket ? dismissal(ball) : batter}</p>
      <Commentary ball={ball} className="mt-0.5 font-medium" />
    </li>
  );
}

/** Between innings and between matches: who needs what, or who won, with three highlights. */
function Ending({ over: { last, ending } }: { over: FeedOver }) {
  const { battingTeam, score, instance, innings } = last;
  const highlights = useMatch((state) => state.highlights[inningsKey(instance, innings)]);
  return (
    <div className="arena arena-quiet on-field rounded-2xl p-5" style={worldOf(battingTeam)}>
      <p className="title text-2xl">{ending}</p>
      <p className="mt-1 text-soft">
        {nameOf(battingTeam)} made {score.runs}/{score.wickets} in {score.overs} overs.
      </p>
      {highlights && (
        <ul className="mt-4 grid gap-2">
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
      <div role="status" className="mt-4 panel-box p-5">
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
    return <p className="mt-4 panel-box p-5">First ball coming up</p>;
  }
  return (
    <div aria-hidden className="mt-4 grid gap-3">
      {[60, 44, 13, 13].map((height, i) => (
        <div key={i} className="wait panel-box" style={{ height: `${height / 4}rem` }} />
      ))}
    </div>
  );
}
