'use client';

import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Badge } from '@/components/Badge';
import { briefly, situation } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { Digits, SCORE_BADGE } from './Scoreboard';

/** One line of score that stays at the top while the big one is off screen. */
export function ScoreBar({ links }: { links: ReactNode }) {
  const line = useMatch(useShallow(scorelineOf));
  const card = useMatch((state) => state.cards.at(-1));
  const live = useMatch((state) => state.animate);
  if (!line) return null;
  const { score, batting } = line;
  return (
    <div className="on-cloth woven">
      <div className="wrap flex h-14 items-center gap-3">
        {/* the big score has said all of this to a screen reader already */}
        <p aria-hidden className="flex min-w-0 flex-1 items-center gap-3">
          <Badge team={batting} className="w-8" sizes={SCORE_BADGE} />
          <span className="num text-[2rem]">
            <Digits text={`${score.runs}/${score.wickets}`} live={live} />
          </span>
          <span className="num text-xl text-soft">{score.overs}</span>
          <span className="truncate font-semibold tabular-nums max-lg:hidden">
            {situation(line, card)}
          </span>
          <span className="ml-auto font-semibold whitespace-nowrap tabular-nums lg:hidden">
            {briefly(score)}
          </span>
        </p>
        {links}
      </div>
    </div>
  );
}
