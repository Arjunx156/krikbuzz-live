'use client';

import { useShallow } from 'zustand/react/shallow';
import { Crest } from '@/components/Crest';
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
    <div aria-hidden className="strap rounded-none! shadow-[inset_0_-1px_0_rgb(255_255_255/0.12)]!">
      <div className="wrap flex h-15 items-center gap-3 tabular-nums lg:gap-4">
        <Crest team={batting} className="size-10" />
        <Digits
          text={`${score.runs}/${score.wickets}`}
          still={!playing}
          className="score text-[2.5rem]"
        />
        <span className="num text-2xl text-soft">{score.overs}</span>
        <span className="ml-auto font-bold lg:text-lg">
          {need ? `Need ${need.runs} from ${need.balls}` : `Rate ${score.runRate.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
}
