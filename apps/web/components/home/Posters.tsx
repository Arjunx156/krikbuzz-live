'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import { Brand } from '@/components/Brand';
import { Menu } from '@/components/Menu';
import { getMatches } from '@/lib/api';
import { useLatest } from '@/lib/useLatest';
import { usePageColour } from '@/lib/usePageColour';
import { Poster } from './Poster';

export function Posters({ first }: { first: MatchSummary[] | null }) {
  const { data: matches, failed } = useLatest(() => getMatches(), 3_000, first);

  usePageColour(matches?.[0]?.battingTeam ?? 'HAW');

  if (!matches || matches.length === 0) {
    return (
      <div className="relative grid min-h-[80svh] content-end bg-field p-4 pb-12 text-on sm:p-8">
        <div className="poster-bar">
          <Brand />
          <Menu />
        </div>
        <p role="status" className="max-w-3xl heading text-4xl! sm:text-6xl!">
          {failed ? "Can't reach the ground. Trying again." : 'Finding the match'}
        </p>
      </div>
    );
  }
  return matches.map((match, i) => <Poster key={match.id} match={match} first={i === 0} />);
}
