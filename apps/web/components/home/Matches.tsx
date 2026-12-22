'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Brand } from '@/components/Brand';
import { Crest } from '@/components/Crest';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { getMatches } from '@/lib/api';
import { situation } from '@/lib/feed';
import { nameOf, worldOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** Every match that is on. The first fills the page like a poster, the others are a row each. */
export function Matches({ first }: { first: MatchSummary[] | null }) {
  const { data: matches, failed } = useLatest(() => getMatches(), 2_500, first);
  const [main, ...others] = matches ?? [];
  const line = main ? lineOf(main) : null;
  const batting = line?.batting ?? 'PAN';
  const bowling = line?.bowling ?? 'HAW';
  return (
    <div className="world" style={worldOf(batting, bowling)}>
      <Ground />
      <div className="wrap grid min-h-svh grid-rows-[auto_1fr_auto] pb-6 lg:pb-12">
        <div className="flex min-h-14 items-center justify-between lg:min-h-18">
          <Brand />
          <Menu />
        </div>
        <div className="grid content-center items-center gap-x-10 gap-y-8 py-6 lg:grid-cols-[1fr_1.15fr] lg:pb-14">
          <div className="lg:order-2">
            <div className="flex justify-center gap-1 lg:gap-4">
              <Side team={batting} />
              <Side team={bowling} />
            </div>
          </div>
          <div className="max-lg:text-center">
            <h1 className="title text-[2.75rem] lg:text-6xl xl:text-[5.25rem]">
              Live cricket, ball by ball
            </h1>
            <p className="mt-4 text-lg max-lg:mx-auto max-lg:max-w-[32ch] lg:mt-6 lg:max-w-[36ch] lg:text-xl">
              Follow the score, call the next over, chat with other fans and ask the scorecard.
            </p>
          </div>
        </div>
        {main ? (
          <Main match={main} />
        ) : (
          <p role="status" className="strap p-6 title text-2xl">
            {failed ? "Can't reach the server. Trying again." : 'Finding the match'}
          </p>
        )}
      </div>
      {others.length > 0 && (
        <section aria-labelledby="others" className="wrap mt-6">
          <h2 id="others" className="title text-2xl lg:text-3xl">
            Also on
          </h2>
          <ul className="mt-4 grid gap-3">
            {others.map((match) => (
              <Row key={match.id} match={match} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const lineOf = ({ score, innings, battingTeam: batting, teams }: MatchSummary) => ({
  score,
  innings,
  batting,
  bowling: teams.a === batting ? teams.b : teams.a,
});

const Side = ({ team }: { team: string }) => (
  <div className="grid justify-items-center">
    <Crest team={team} className="size-44 lg:size-[min(20rem,22vw)]" />
    <p className="relative mt-1 font-bold lg:mt-3 lg:text-xl">{nameOf(team)}</p>
  </div>
);

/** The match that is on: its score on one bar, and the way in. */
function Main({ match }: { match: MatchSummary }) {
  const line = lineOf(match);
  return (
    <section
      aria-labelledby="on-now"
      className="strap grid items-center gap-x-12 gap-y-4 p-4 lg:grid-cols-[auto_1fr_auto] lg:py-6 lg:pr-7 lg:pl-8"
    >
      <h2 id="on-now" className="sr-only">
        {match.title}
      </h2>
      <ScoreOf match={match}>
        <span className="num text-3xl lg:text-4xl">{match.score.overs}</span> overs
      </ScoreOf>
      <p className="title text-xl lg:text-3xl">{situation(line)}</p>
      <Link href={`/match/${match.id}`} className="button lg:min-h-15 lg:px-10 lg:text-lg">
        Follow live
      </Link>
    </section>
  );
}

const ScoreOf = ({ match, children }: { match: MatchSummary; children?: ReactNode }) => (
  <p className="flex items-baseline gap-3 lg:gap-4">
    <span className="text-lg font-bold text-accent lg:text-2xl">{match.battingTeam}</span>
    <span className="score text-6xl lg:text-7xl">
      {match.score.runs}/{match.score.wickets}
    </span>
    <span>{children}</span>
  </p>
);

function Row({ match }: { match: MatchSummary }) {
  const line = lineOf(match);
  return (
    <li>
      <Link
        href={`/match/${match.id}`}
        style={worldOf(line.batting, line.bowling)}
        className="press panel-box flex flex-wrap items-center gap-x-4 gap-y-3 p-4 lg:px-8"
      >
        <span className="flex">
          <Crest team={line.batting} className="size-14" />
          <Crest team={line.bowling} className="-ml-2 size-14" />
        </span>
        <span className="flex-1">
          <span className="block text-lg font-bold">{match.title}</span>
          <span className="block text-soft">{situation(line)}</span>
        </span>
        <span className="score text-5xl">
          {match.score.runs}/{match.score.wickets}
        </span>
      </Link>
    </li>
  );
}
