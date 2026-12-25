'use client';

import { Fragment, useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Badge } from '@/components/Badge';
import { Cloth, Light } from '@/components/Cloth';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { Sewn } from '@/components/Sewn';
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

/** The score, sewn onto the shirt of the side that is batting. `small` leaves only the top bar on a phone. */
export function Scoreboard({ small, links }: { small: boolean; links: ReactNode }) {
  const batting = useMatch((state) => scorelineOf(state)?.batting ?? 'HAW');
  const onPhone = small ? 'max-lg:hidden' : '';
  return (
    <header
      className={`on-cloth hero ${small ? 'bar-only max-lg:after:hidden' : 'max-lg:h-(--high)'}`}
    >
      <TopBar>
        {links}
        <div className="label ml-auto flex items-center">
          <ConnectionButton />
          <AlertsButton />
          <Menu />
        </div>
      </TopBar>
      <Cloth team={batting} />
      <div className={`hero-words wrap ${onPhone}`}>
        <Score />
      </div>
      <Light />
      <Ground className={onPhone}>
        <Shots />
      </Ground>
    </header>
  );
}

/** The bar at the top asks for the same picture as the big score, so it is there already. */
export const SCORE_BADGE = '(min-width: 64rem) 6rem, 3rem';

function Score() {
  const line = useMatch(useShallow(scorelineOf));
  const live = useMatch((state) => state.animate);
  if (!line) {
    return (
      <div role="status" className="words">
        <p className="title text-2xl">Finding the match</p>
        <Sewn text="---" className="score mt-4" />
      </div>
    );
  }
  const { score, batting, bowling } = line;
  const { runs, wickets, overs, target } = score;
  return (
    <div className="words">
      <div className="flex items-center gap-3 lg:gap-5">
        <Badge team={batting} className="w-12 lg:w-24" sizes={SCORE_BADGE} first />
        <p>
          <span className="block title text-[1.375rem] lg:text-4xl">{nameOf(batting)}</span>
          <span className="block lg:mt-1.5 lg:text-xl">
            {target === null ? 'batting' : `chasing ${target}`} v {nameOf(bowling)}
          </span>
        </p>
      </div>
      <p className="sr-only">
        {runs} for {wickets} after {overs} overs
      </p>
      <SewnScore
        key={`${runs}/${wickets}`}
        runs={runs}
        wickets={wickets}
        moves={live}
        className="score mt-2.5 lg:mt-5"
      />
      <Headline className="mt-3 text-[1.4375rem] lg:mt-7 lg:text-[min(2.25rem,100cqw/12.6)]" />
      <p className="pace mt-0.5 text-[0.9375rem] tabular-nums lg:mt-2 lg:text-xl">
        {pace(score).map((words) => (
          <Fragment key={words}>
            <span className="inline-block">{words}</span>{' '}
          </Fragment>
        ))}
      </p>
    </div>
  );
}

/** A new score is pressed on. The one that a page opens with is just there. */
export function SewnScore(props: {
  runs: number;
  wickets: number;
  moves: boolean;
  className: string;
}) {
  const [pressed] = useState(props.moves);
  return (
    <Sewn
      text={`${props.runs}`}
      small={`/${props.wickets}`}
      className={`${props.className} ${pressed ? 'press-on' : ''}`}
    />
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
