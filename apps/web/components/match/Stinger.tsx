'use client';

import { FitText } from '@/components/FitText';
import { worldOf } from '@/lib/teams';
import type { Sides } from './Stage';

/** The page changes colour at this point, while the stinger hides it. */
export const COVERED_MS = 420;

/**
 * The full-screen wipe television uses between two pictures. Here it marks a change of innings:
 * the new batting side sweeps across, and the page behind it is theirs when it leaves.
 */
export function Stinger({ sides, line }: { sides: Sides; line: string }) {
  return (
    <div aria-hidden className="stinger" style={worldOf(sides.batting, sides.bowling)}>
      <span className="stinger-block bg-away" />
      <span className="stinger-block bg-pop [animation-delay:60ms]" />
      <span
        data-team={sides.batting}
        className="stinger-block weave bg-field [animation-delay:120ms]"
      />
      <div className="stinger-text">
        <FitText text={sides.batting} size={46} />
        <p className="mt-6 heading">{line}</p>
      </div>
    </div>
  );
}
