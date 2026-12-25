'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import { Ground } from '@/components/Ground';
import { Headline } from '@/components/match/Scoreboard';
import { Shots } from '@/components/match/Shots';
import { Sides } from '@/components/match/Sides';
import { Menu } from '@/components/Menu';
import { TopBar } from '@/components/TopBar';
import { getMatches } from '@/lib/api';
import { sidesOf, situation } from '@/lib/feed';
import { MatchProvider, useMatch } from '@/lib/match';
import { useSession } from '@/lib/session';
import { scorelineOf } from '@/lib/store';
import { useLatest } from '@/lib/useLatest';

/** The match that is always on. */
const DEMO = 'demo';

/** The live match on its ground, and under it whatever else is on. */
export function Home({ first }: { first: MatchSummary[] | null }) {
  const demo = first?.find(({ id }) => id === DEMO);
  return (
    <>
      {/* the page comes with the score, and the balls follow */}
      <MatchProvider
        matchId={DEMO}
        snapshot={demo ? { match: demo, balls: [], highlights: [] } : null}
        watching={false}
      >
        <LiveMatch />
      </MatchProvider>
      <AlsoOn first={first} />
    </>
  );
}

function LiveMatch() {
  const loggedOut = useSession((state) => !state.session);
  return (
    <div className="home-screen on-grass grounds min-h-svh lg:min-h-(--high)">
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
      <div className="wrap flex flex-col gap-7 pt-4 pb-5 lg:flex-1 lg:justify-between lg:pt-[5svh] lg:pb-12">
        <div className="words">
          <h1 className="painted slogan">
            <span className="block">Live cricket,</span> <span className="block">ball by ball</span>
          </h1>
          <p className="mt-4 max-w-[34ch] text-pretty text-soft lg:mt-7 lg:text-[1.375rem] lg:text-text">
            Follow every ball, call the next over, chat with other fans and ask the scorecard.
          </p>
        </div>
        <Score />
      </div>
      <Ground>
        <Shots />
      </Ground>
    </div>
  );
}

function Score() {
  const cards = useMatch((state) => state.cards);
  const summary = useMatch((state) => state.summary);
  const lost = useMatch(({ connection }) => ['reconnecting', 'offline'].includes(connection.phase));
  const live = useMatch((state) => state.animate);
  const sides = sidesOf(cards, summary);
  return (
    <div className="words">
      <h2 className="sr-only">On now</h2>
      {sides.length > 0 ? (
        <>
          <Sides sides={sides} live={live} />
          <Headline className="mt-2 text-xl lg:mt-3 lg:text-2xl" />
        </>
      ) : (
        <p role="status" className="title text-2xl">
          Finding the match
        </p>
      )}
      {lost && <p className="mt-1 text-soft">Can&apos;t reach the server. Trying again.</p>}
      <Link
        href={`/match/${DEMO}`}
        className="button mt-5 lg:mt-6 lg:min-h-14! lg:px-8! lg:text-lg"
      >
        Follow live
      </Link>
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
