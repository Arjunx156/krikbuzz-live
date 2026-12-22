'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { Crest } from '@/components/Crest';
import { Menu } from '@/components/Menu';
import { getMatches } from '@/lib/api';
import { situation } from '@/lib/feed';
import { nameOf, worldOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** Every match that is on. The first fills the top of the page, the others are a row each. */
export function Matches({ first }: { first: MatchSummary[] | null }) {
  const { data: matches, failed } = useLatest(() => getMatches(), 2_500, first);
  const [main, ...others] = matches ?? [];
  const line = main ? lineOf(main) : null;
  return (
    <>
      <div className="arena on-field" style={worldOf(line?.batting ?? 'HAW', line?.bowling)}>
        <div className="wrap flex min-h-14 items-center justify-between lg:min-h-18">
          <Brand />
          <Menu />
        </div>
        <div className="wrap grid gap-x-16 gap-y-8 pt-8 pb-10 lg:min-h-[calc(100svh-10rem)] lg:grid-cols-[1fr_1.1fr] lg:items-center lg:pt-0 lg:pb-16">
          <div>
            <h1 className="title text-[2.6rem] lg:text-6xl xl:text-7xl">
              Live cricket, ball by ball
            </h1>
            <p className="mt-4 max-w-[36ch] text-lg lg:text-xl">
              Follow the score, call the next over, chat with other fans and ask the scorecard.
            </p>
          </div>
          {main ? (
            <Main match={main} />
          ) : (
            <p role="status" className="title text-3xl">
              {failed ? "Can't reach the server. Trying again." : 'Finding the match'}
            </p>
          )}
        </div>
      </div>
      {others.length > 0 && (
        <section aria-labelledby="others" className="wrap mt-10">
          <h2 id="others" className="title text-2xl">
            Also on
          </h2>
          <ul className="mt-4 grid gap-3">
            {others.map((match) => (
              <Row key={match.id} match={match} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const lineOf = ({ score, innings, battingTeam: batting, teams }: MatchSummary) => ({
  score,
  innings,
  batting,
  bowling: teams.a === batting ? teams.b : teams.a,
});

/** The match that is on: both crests, the score between them, and the way in. */
function Main({ match }: { match: MatchSummary }) {
  const { id, score } = match;
  const line = lineOf(match);
  return (
    <section
      aria-labelledby="on-now"
      className="glass rounded-3xl p-5 text-center sm:p-8 lg:px-10 lg:py-9"
    >
      <h2 id="on-now" className="sr-only">
        {match.title}
      </h2>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Side team={line.batting} />
        <p>
          <span className="num block text-[min(4rem,15vw)] lg:text-7xl xl:text-8xl">
            {score.runs}/{score.wickets}
          </span>
          <span className="mt-1 block tabular-nums lg:text-xl">{score.overs} overs</span>
        </p>
        <Side team={line.bowling} />
      </div>
      <p className="mt-5 title text-2xl lg:mt-7 lg:text-4xl">{situation(line)}</p>
      <Link href={`/match/${id}`} className="button mt-6 w-full lg:min-h-14 lg:text-lg">
        Follow live
      </Link>
    </section>
  );
}

function Side({ team }: { team: string }) {
  return (
    <div className="grid justify-items-center gap-2">
      <Crest team={team} className="w-full max-w-24 lg:max-w-36" />
      <p className="text-sm leading-tight font-bold sm:text-base lg:text-lg">{nameOf(team)}</p>
    </div>
  );
}

function Row({ match }: { match: MatchSummary }) {
  const { id, title, score, battingTeam } = match;
  return (
    <li>
      <Link
        href={`/match/${id}`}
        className="press flex min-h-20 flex-wrap items-center justify-between gap-x-6 panel-box px-5 py-3"
      >
        <span>
          <span className="block font-bold">{title}</span>
          <span className="block text-soft">{situation(lineOf(match))}</span>
        </span>
        <span className="num text-3xl">
          {battingTeam} {score.runs}/{score.wickets}
        </span>
      </Link>
    </li>
  );
}
