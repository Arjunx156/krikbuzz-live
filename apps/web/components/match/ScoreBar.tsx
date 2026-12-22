'use client';

import { useShallow } from 'zustand/react/shallow';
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
    <div aria-hidden className="on-field border-t border-line">
      <div className="wrap flex h-14 items-center gap-3 tabular-nums">
        <span className="title text-lg text-accent">{batting}</span>
        <Digits text={`${score.runs}/${score.wickets}`} still={!playing} className="text-3xl" />
        <span className="text-soft">{score.overs}</span>
        <span className="ml-auto font-semibold">
          {need ? `Need ${need.runs} from ${need.balls}` : `Rate ${score.runRate.toFixed(2)}`}
        </span>
      </div>
    </div>
  );
}
