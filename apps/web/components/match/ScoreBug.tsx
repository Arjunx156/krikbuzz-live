'use client';

import { useShallow } from 'zustand/react/shallow';
import { chase, closing } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import { scorelineOf } from '@/lib/store';

/** The small score in the corner of a broadcast. It drops in once the big one scrolls away. */
export function ScoreBug({ show }: { show: boolean }) {
  const line = useMatch(useShallow(scorelineOf));
  const still = useStill();
  if (!line) return null;
  const { score, batting } = line;
  const need = chase(score);
  const over = closing(line);
  return (
    <button
      type="button"
      inert={!show}
      onClick={() => scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' })}
      className={`fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between gap-3 bg-field px-4 text-on transition-transform duration-300 ease-out lg:hidden ${show ? '' : '-translate-y-full'}`}
    >
      <span className="sr-only">Back to the match. </span>
      <span className="flex items-baseline gap-2.5">
        <span className="big">{batting}</span>
        <span className="text-3xl big-narrow">
          {score.runs}/{score.wickets}
        </span>
        <span>{score.overs}</span>
      </span>
      <span className="font-semibold">
        {over?.short ??
          (need ? `${need.runs} off ${need.balls}` : `${score.runRate.toFixed(2)} an over`)}
      </span>
    </button>
  );
}
