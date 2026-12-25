'use client';

import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Flag } from '@/components/Flag';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { TopBar } from '@/components/TopBar';
import { moment, pace, situation } from '@/lib/feed';
import { useMatch, useOnBall } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { AlertsButton } from './Alerts';
import { ConnectionButton } from './Connection';
import { Shots } from './Shots';

/** A six or a wicket has the headline for this long, which is until just after the next ball. */
const MOMENT_MS = 3_500;

/** The score on the grass, next to every shot that made it. `small` leaves only the top bar on a phone. */
export function Scoreboard({ small, links }: { small: boolean; links: ReactNode }) {
  const onPhone = small ? 'max-lg:hidden' : '';
  return (
    <header className={`on-grass grounds ${small ? '' : 'max-lg:h-(--high)'}`}>
      <div>
        <TopBar>
          {links}
          <div className="ml-auto flex items-center">
            <ConnectionButton />
            <AlertsButton />
            <Menu />
          </div>
        </TopBar>
        <div className={`wrap ${onPhone}`}>
          <Score />
        </div>
      </div>
      <div className={`contents ${onPhone}`}>
        <Ground>
          <Shots />
        </Ground>
      </div>
    </header>
  );
}

function Score() {
  const line = useMatch(useShallow(scorelineOf));
  const live = useMatch((state) => state.animate);
  if (!line) {
    return (
      <div role="status" className="words">
        <p className="title text-2xl">Finding the match</p>
        <p className="painted score mt-2.5 lg:mt-4" style={{ '--chars': 4 } as CSSProperties}>
          ---
        </p>
      </div>
    );
  }
  const { score, batting, bowling } = line;
  const { runs, wickets, overs } = score;
  const text = `${runs}/${wickets}`;
  return (
    <div className="words">
      <p className="flex items-center gap-2.5 text-lg whitespace-nowrap xl:gap-3 xl:text-2xl">
        <Flag team={batting} className="h-[0.85em]" />
        <span className="title">{nameOf(batting)}</span>
        <span className="text-soft xl:text-xl">
          v <span className="max-xl:hidden">{nameOf(bowling)}</span>
          <span className="xl:hidden">{bowling}</span>
        </span>
        <span aria-hidden className="ml-auto num text-[1.375rem] xl:hidden">
          {overs} overs
        </span>
      </p>
      <p className="sr-only">
        {runs} for {wickets} after {overs} overs
      </p>
      <p
        aria-hidden
        className="painted score mt-2.5 lg:mt-4"
        style={{ '--chars': Math.max(4, text.length) } as CSSProperties}
      >
        <Digits text={text} live={live} />
      </p>
      <Headline className="mt-3 text-[1.4375rem] lg:mt-5 lg:text-[min(2.125rem,100cqw/12.6)]" />
      <p className="mt-1 text-soft tabular-nums xl:mt-2 xl:text-xl">
        <span className="max-xl:hidden">{overs} overs. </span>
        {pace(score)}
      </p>
    </div>
  );
}

/** What the score means. After a six or a wicket it says that first. */
export function Headline({ className }: { className: string }) {
  const line = useMatch(useShallow(scorelineOf));
  const card = useMatch((state) => state.cards.at(-1));
  const [big, setBig] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useOnBall((ball, { cards }) => {
    const text = moment(ball, cards.at(-1)!);
    if (!text) return;
    clearTimeout(timer.current);
    setBig(text);
    timer.current = setTimeout(() => setBig(null), MOMENT_MS);
  });
  if (!line) return null;
  return (
    <p className={`overflow-hidden title tabular-nums ${className}`}>
      {/* a new key makes it roll in */}
      <span key={big ?? 'score'} className={`block ${big ? 'roll' : ''}`}>
        {big ?? situation(line, card)}
      </span>
    </p>
  );
}

/** The keys are what tells React which digits have changed, so only those are new. */
export const Digits = ({ text, live }: { text: string; live: boolean }) => (
  <span className="digits">
    {[...text].map((digit, i) => (
      <Digit key={`${i}${digit}`} rolls={live}>
        {digit}
      </Digit>
    ))}
  </span>
);

/** A digit that comes in with a live ball rolls up. The ones a page opens with are just there. */
function Digit({ rolls, children }: { rolls: boolean; children: string }) {
  const [rolling] = useState(rolls);
  return <span className={rolling ? 'roll' : ''}>{children}</span>;
}
