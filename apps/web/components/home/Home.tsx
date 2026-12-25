'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/Badge';
import { Cloth, Light, Seam } from '@/components/Cloth';
import { Headline, SewnScore } from '@/components/match/Scoreboard';
import { Sides } from '@/components/match/Sides';
import { Menu } from '@/components/Menu';
import { TopBar } from '@/components/TopBar';
import { getMatches } from '@/lib/api';
import { sidesOf, situation, type Side } from '@/lib/feed';
import { MatchProvider, useMatch } from '@/lib/match';
import { useSession } from '@/lib/session';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** The match that is always on. */
const DEMO = 'demo';

/** The live match, and under it whatever else is on. The children go at the end of the page. */
export function Home({ first, children }: { first: MatchSummary[] | null; children: ReactNode }) {
  const demo = first?.find(({ id }) => id === DEMO);
  return (
    // the page comes with the score, and the balls follow
    <MatchProvider
      matchId={DEMO}
      snapshot={demo ? { match: demo, balls: [], highlights: [] } : null}
      watching={false}
    >
      <Dressed>
        <main>
          <LiveMatch />
          <AlsoOn first={first} />
        </main>
        {children}
      </Dressed>
    </MatchProvider>
  );
}

/** Everything wears the colours of the side that is batting. */
function Dressed({ children }: { children: ReactNode }) {
  const batting = useMatch((state) => scorelineOf(state)?.batting);
  return <div data-team={batting}>{children}</div>;
}

/** The shirts of the two sides sewn together, each with its badge and what it has made. */
function LiveMatch() {
  const loggedOut = useSession((state) => !state.session);
  const cards = useMatch((state) => state.cards);
  const summary = useMatch((state) => state.summary);
  const lost = useMatch(({ connection }) => ['reconnecting', 'offline'].includes(connection.phase));
  const sides = sidesOf(cards, summary);
  const batting = sides.find((side) => side.batting);
  const other = sides.find((side) => !side.batting);
  return (
    <header className="on-cloth hero meeting">
      <TopBar>
        <div className="ml-auto flex items-center gap-5">
          {loggedOut && (
            <Link href="/login" className="press inline-flex min-h-11 items-center font-semibold">
              Log in
            </Link>
          )}
          <Menu />
        </div>
      </TopBar>
      <Cloth team={batting?.team ?? 'HAW'} />
      <div aria-hidden className="across">
        <div>
          <Cloth team={other?.team ?? 'PAN'} />
        </div>
        <Seam />
      </div>
      <div className="slogan words">
        <h1 className="title">
          <span className="block">Live cricket,</span> <span className="block">ball by ball</span>
        </h1>
        <p className="mt-3 max-w-[34ch] text-pretty lg:mt-6 lg:text-[1.375rem]">
          Follow every ball, predict the next over, chat with other fans and ask the scorecard.
        </p>
      </div>
      <h2 className="sr-only">On now</h2>
      {batting && <Team side={batting} className="one" />}
      {other && <Team side={other} className="two" />}
      <div className="onward">
        {batting ? (
          <Headline className="text-[1.375rem] lg:text-[1.75rem]" />
        ) : (
          <p role="status" className="title text-2xl">
            Finding the match
          </p>
        )}
        {lost && <p className="mt-1">Can&apos;t reach the server. Trying again.</p>}
        <Link href={`/match/${DEMO}`} className="button mt-4 min-h-14! px-8! text-lg lg:mt-6">
          Follow live
        </Link>
      </div>
      <Light />
    </header>
  );
}

function Team({ side, className }: { side: Side; className: string }) {
  const { team, total } = side;
  const live = useMatch((state) => state.animate);
  return (
    <div className={`team ${className}`} data-team={team}>
      {/* 6rem on a phone, but there the middle picture is sharp enough at half the weight */}
      <Badge team={team} className="w-(--badge)" sizes="(min-width: 64rem) 16rem, 4.5rem" first />
      <div>
        <p className="title text-xl lg:text-[1.75rem]">{nameOf(team)}</p>
        {total ? (
          <>
            <p className="sr-only">
              {total.runs} for {total.wickets}
            </p>
            <SewnScore
              key={`${total.runs}/${total.wickets}`}
              runs={total.runs}
              wickets={total.wickets}
              moves={live}
              className="mt-2 text-[4.75rem] lg:mt-4 lg:text-[7.5rem]"
            />
            <p className="mt-1 tabular-nums lg:mt-2 lg:text-xl">{total.overs} overs</p>
          </>
        ) : (
          <p className="mt-1 lg:text-xl">Yet to bat</p>
        )}
      </div>
    </div>
  );
}

/** Matches that an admin has started next to the demo. */
function AlsoOn({ first }: { first: MatchSummary[] | null }) {
  const { data } = useLatest(() => getMatches(), 5_000, first);
  const matches = data?.filter(({ id }) => id !== DEMO) ?? [];
  if (matches.length === 0) return null;
  return (
    <section aria-labelledby="also-title" className="wrap py-10 lg:py-14">
      <h2 id="also-title" className="title text-2xl lg:text-3xl">
        Also on
      </h2>
      <ul className="mt-4 grid gap-4 lg:mt-6 lg:grid-cols-2">
        {matches.map((match) => (
          <li key={match.id}>
            <Link
              href={`/match/${match.id}`}
              className="press block rounded-lg bg-tint px-5 py-4 hover:bg-line lg:px-6 lg:py-5"
            >
              <Sides sides={sidesOf([], match)} />
              <p className="mt-1 font-semibold">
                {situation(scorelineOf({ balls: [], summary: match })!)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
