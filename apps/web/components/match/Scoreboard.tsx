'use client';

import { formatOvers, inningsIsOver, projectedScore } from '@krikbuzz/shared';
import type { CSSProperties, ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Brand } from '@/components/Brand';
import { Flag } from '@/components/Flag';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { situation } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { AlertsButton } from './Alerts';
import { ConnectionButton } from './Connection';
import { Shots } from './Shots';

/** One six would project a score of 720, so wait two overs before guessing. */
const ENOUGH_TO_PROJECT = 12;

/** The score on the grass, next to every shot that made it. `small` leaves only the top bar on a phone. */
export function Scoreboard({ small }: { small: boolean }) {
  return (
    <header className="on-grass relative isolate bg-shade">
      <div className={small ? 'max-lg:hidden' : ''}>
        <Ground>
          <Shots />
        </Ground>
      </div>
      <div className="wrap flex min-h-15 items-center justify-between lg:min-h-18">
        <Brand />
        <div className="flex items-center rounded-lg sm:bg-shade sm:px-3">
          <ConnectionButton />
          <AlertsButton />
          <Menu />
        </div>
      </div>
      <div className={`wrap ${small ? 'max-lg:hidden' : ''}`}>
        <Score />
      </div>
      <Key />
    </header>
  );
}

/** What the lines on the ground are. A phone has no room outside the rope for it. */
const Key = () => (
  <div aria-hidden className="absolute inset-x-0 bottom-6 max-lg:hidden">
    <div className="wrap flex justify-end">
      <ul className="flex gap-6 rounded-lg bg-shade px-4 py-2 text-[0.9375rem]">
        {KEYS.map(([label, line]) => (
          <li key={label} className="flex items-center gap-2">
            <i className={`w-6 rounded-full ${line}`} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  </div>
);
const KEYS = [
  ['1, 2 or 3', 'h-px bg-white/60'],
  ['Four', 'h-0.75 bg-white'],
  ['Six', 'h-0.75 bg-six'],
] as const;

function Score() {
  const line = useMatch(useShallow(scorelineOf));
  // the score is simply there when the page opens; digits that change after that roll in
  const playing = useMatch((state) => state.animate);
  const first = useMatch((state) => (state.cards.length > 1 ? state.cards[0] : undefined));
  if (!line) {
    return (
      <div role="status" className="board">
        <p className="title text-2xl">Finding the match</p>
        <p className="painted mt-3 text-[9rem] lg:text-[17rem]">---</p>
      </div>
    );
  }
  const { score, batting, bowling } = line;
  const { runs, wickets, overs, runRate, requiredRate, legalBalls, target } = score;
  const text = `${runs}/${wickets}`;
  const chasing = requiredRate !== null && !inningsIsOver(score);
  const projecting = target === null && legalBalls >= ENOUGH_TO_PROJECT;
  return (
    <div className="board">
      <p className="flex items-center gap-2.5 title text-xl lg:gap-3.5 lg:text-3xl">
        <Flag team={batting} className="h-[0.9em]" />
        {nameOf(batting)}
      </p>
      <p className="sr-only">
        {runs} for {wickets} after {overs} overs
      </p>
      {/* six characters have to fit in the space of four */}
      <p
        aria-hidden
        className="painted board-score mt-3 lg:mt-5"
        style={{ '--chars': Math.max(4, text.length) } as CSSProperties}
      >
        <Digits text={text} still={!playing} />
      </p>
      <p className="mt-3.5 title text-[1.375rem] lg:mt-6 lg:text-4xl">{situation(line)}</p>
      <dl className="mt-2 flex gap-x-5 sm:mt-4 sm:gap-x-8 lg:mt-5 lg:gap-x-10">
        <Stat label="Overs">{overs}</Stat>
        <Stat label="Run rate">{runRate.toFixed(2)}</Stat>
        {chasing && <Stat label="Required">{requiredRate.toFixed(2)}</Stat>}
        {projecting && <Stat label="At this rate">{projectedScore(runs, legalBalls)}</Stat>}
        {/* a phone has no room for it, and it is on the scorecard */}
        {first && (
          <Stat label={`${bowling} in ${formatOvers(first.legalBalls)}`} className="max-sm:hidden">
            {first.runs}/{first.wickets}
          </Stat>
        )}
      </dl>
    </div>
  );
}

const Stat = (props: { label: string; children: ReactNode; className?: string }) => (
  <div
    className={`flex flex-row-reverse items-baseline justify-end gap-1.5 sm:flex-col-reverse sm:items-start sm:gap-1 ${props.className ?? ''}`}
  >
    <dt className="text-[0.9375rem] whitespace-nowrap text-soft lg:text-base">{props.label}</dt>
    <dd className="num text-2xl lg:text-4xl">{props.children}</dd>
  </div>
);

/** Only the digits that changed roll. The keys are what tells React which ones those are. */
export function Digits({ text, still }: { text: string; still: boolean }) {
  return (
    <span className="digits" data-still={still}>
      {[...text].map((digit, i) => (
        <span key={`${i}${digit}`}>{digit}</span>
      ))}
    </span>
  );
}
