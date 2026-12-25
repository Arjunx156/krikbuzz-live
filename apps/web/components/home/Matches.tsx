'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { Flag } from '@/components/Flag';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { getMatches } from '@/lib/api';
import { situation } from '@/lib/feed';
import { nameOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** The ground with nobody on it yet, and under it every match that is on. */
export function Matches({ first }: { first: MatchSummary[] | null }) {
  const { data: matches, failed } = useLatest(() => getMatches(), 2_500, first);
  return (
    <div className="grid min-h-svh grid-rows-[1fr_auto]">
      <div className="keep-shade on-grass relative isolate">
        <Ground />
        <div className="wrap">
          <div className="flex min-h-15 items-center justify-between lg:min-h-18">
            <Brand />
            <Menu />
          </div>
          <div className="pt-6 pb-10 lg:pt-[9svh]">
            <h1 className="painted max-w-[9ch] text-[min(5.75rem,22vw)] sm:text-[5.5rem] lg:text-[min(9.5rem,9.6vw)]">
              Live cricket, ball by ball
            </h1>
            <p className="mt-6 max-w-[30ch] text-lg lg:mt-9 lg:text-2xl">
              Follow the score, call the next over, chat with other fans and ask the scorecard.
            </p>
          </div>
        </div>
      </div>
      <section aria-labelledby="on-now" className="wrap py-6 lg:py-9">
        <h2 id="on-now" className="sr-only">
          On now
        </h2>
        {matches?.length ? (
          <ul className="grid gap-6">
            {matches.map((match) => (
              <Match key={match.id} match={match} />
            ))}
          </ul>
        ) : (
          <p role="status" className="title text-2xl">
            {failed ? "Can't reach the server. Trying again." : 'Finding the match'}
          </p>
        )}
      </section>
    </div>
  );
}

function Match({ match }: { match: MatchSummary }) {
  const { id, score, innings, battingTeam: batting, teams } = match;
  const bowling = teams.a === batting ? teams.b : teams.a;
  return (
    <li className="grid items-center gap-x-14 gap-y-4 lg:grid-cols-[auto_1fr_auto]">
      <div className="flex items-end justify-between gap-6">
        <ul className="grid gap-1.5 text-xl font-semibold lg:text-2xl">
          {[batting, bowling].map((team) => (
            <li key={team} className="flex items-center gap-3">
              <Flag team={team} className="h-5" />
              {nameOf(team)}
            </li>
          ))}
        </ul>
        <p className="num text-[4.25rem] lg:pl-8 lg:text-[5.25rem]">
          <span className="sr-only">{nameOf(batting)} </span>
          {score.runs}/{score.wickets}
        </p>
      </div>
      <p>
        <span className="block title text-xl lg:text-3xl">
          {situation({ score, innings, batting, bowling })}
        </span>
        <span className="text-soft lg:text-lg">after {score.overs} overs</span>
      </p>
      <Link href={`/match/${id}`} className="button lg:min-h-14 lg:px-8 lg:text-lg">
        Follow live
      </Link>
    </li>
  );
}
