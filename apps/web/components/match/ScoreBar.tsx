'use client';

import { useShallow } from 'zustand/react/shallow';
import { Flag } from '@/components/Flag';
import { chase } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { Digits } from './Scoreboard';

/** One line of score that stays at the top while the big one is off screen. */
export function ScoreBar() {
  const line = useMatch(useShallow(scorelineOf));
  const playing = useMatch((state) => state.animate);
  if (!line) return null;
  const { score, batting } = line;
  const need = chase(score);
  return (
    <div aria-hidden className="on-grass bg-shade">
      <div className="wrap flex h-14 items-center gap-3">
        <Flag team={batting} className="h-5" />
        <span className="num text-[2rem]">
          <Digits text={`${score.runs}/${score.wickets}`} still={!playing} />
        </span>
        <span className="num text-xl text-soft">{score.overs}</span>
        <span className="ml-auto font-semibold">
          {need ? `Need ${need.runs} from ${need.balls}` : `Run rate ${score.runRate.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
}
