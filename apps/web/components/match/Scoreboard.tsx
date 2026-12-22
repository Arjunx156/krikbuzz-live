'use client';

import { formatOvers, inningsIsOver, projectedScore } from '@krikbuzz/shared';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Brand } from '@/components/Brand';
import { Crest } from '@/components/Crest';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { situation } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { ConnectionButton } from './Connection';
import { NowCard } from './NowCard';

/** One six would project a score of 720, so wait two overs before guessing. */
const ENOUGH_TO_PROJECT = 12;

/** The score under the floodlights. `small` leaves only the top bar on a phone. */
export function Scoreboard({ small }: { small: boolean }) {
  return (
    <header>
      <Ground>
        <Bloom />
      </Ground>
      <div className="wrap flex min-h-14 items-center justify-between lg:min-h-18">
        <Brand />
        <div className="flex items-center gap-1">
          <ConnectionButton />
          <Menu />
        </div>
      </div>
      <div className={`wrap ${small ? 'max-lg:hidden' : ''}`}>
        <Score />
        <NowCard />
      </div>
    </header>
  );
}

/** The ground answers a six or a wicket. Anything smaller, and it would never be still. */
function Bloom() {
  const last = useMatch((state) => state.balls.at(-1));
  const playing = useMatch((state) => state.animate);
  if (!playing || !last || (!last.wicket && last.runsBat !== 6)) return null;
  return <span key={last.seq} className="bloom" data-kind={last.wicket ? 'wicket' : 'six'} />;
}

function Score() {
  const line = useMatch(useShallow(scorelineOf));
  // the score is simply there when the page opens; digits that change after that roll in
  const playing = useMatch((state) => state.animate);
  const first = useMatch((state) => (state.cards.length > 1 ? state.cards[0] : undefined));
  if (!line) {
    return (
      <div role="status" className="grid min-h-104 content-center text-center">
        <p className="score text-[min(9.5rem,37vw)] lg:text-[15rem]">---</p>
        <p className="mt-4 title text-2xl">Finding the match</p>
      </div>
    );
  }
  const { score, batting, bowling } = line;
  const { runs, wickets, overs, runRate, requiredRate, legalBalls, target } = score;
  const chasing = requiredRate !== null && !inningsIsOver(score);
  const projecting = target === null && legalBalls >= ENOUGH_TO_PROJECT;
  return (
    <div className="grid grid-cols-2 items-center gap-x-6 pt-1 pb-6 text-center sm:grid-cols-[1fr_auto_1fr] lg:pt-2 lg:pb-9">
      <Side team={batting} className="justify-self-start sm:justify-self-center">
        batting
      </Side>
      <Side team={bowling} className="justify-self-end sm:order-3 sm:justify-self-center">
        {first ? `${first.runs}/${first.wickets} in ${formatOvers(first.legalBalls)}` : 'bowling'}
      </Side>
      <div className="col-span-2 mt-1 sm:order-2 sm:col-span-1 sm:mt-0">
        <p className="sr-only">
          {nameOf(batting)} {runs} for {wickets} after {overs} overs
        </p>
        <p aria-hidden className="drop-shadow-[0_6px_18px_rgb(0_0_0/0.65)]">
          <Digits
            text={`${runs}/${wickets}`}
            still={!playing}
            className="score text-[min(9.5rem,37vw)] lg:text-[min(16.5rem,18.5vw)]"
          />
        </p>
        <p className="mt-2 title text-[min(1.35rem,5.5vw)] lg:mt-3 lg:text-3xl xl:text-4xl">
          {situation(line)}
        </p>
        <dl className="mt-4 flex justify-center gap-x-9 lg:mt-6 lg:gap-x-14">
          <Stat label="Overs">{overs}</Stat>
          <Stat label="Run rate">{runRate.toFixed(2)}</Stat>
          {chasing && <Stat label="Required">{requiredRate.toFixed(2)}</Stat>}
          {projecting && <Stat label="At this rate">{projectedScore(runs, legalBalls)}</Stat>}
        </dl>
      </div>
    </div>
  );
}

function Side(props: { team: string; className: string; children: ReactNode }) {
  return (
    <div className={`grid justify-items-center ${props.className}`}>
      <Crest team={props.team} className="size-27 sm:size-36 lg:size-[min(18rem,20vw)]" />
      <p className="relative mt-2 text-[0.9375rem] leading-tight font-bold whitespace-nowrap lg:mt-3 lg:text-xl">
        {nameOf(props.team)}
      </p>
      <p className="relative text-sm tabular-nums lg:text-lg">{props.children}</p>
    </div>
  );
}

const Stat = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col-reverse">
    <dt className="text-sm lg:text-base">{label}</dt>
    <dd className="num text-[1.75rem] lg:text-4xl">{children}</dd>
  </div>
);

/** Only the digits that changed roll. The keys are what tells React which ones those are. */
export function Digits(props: { text: string; still: boolean; className: string }) {
  return (
    <span className={`digits ${props.className}`} data-still={props.still}>
      {[...props.text].map((digit, i) => (
        <span key={`${i}${digit}`}>{digit}</span>
      ))}
    </span>
  );
}
