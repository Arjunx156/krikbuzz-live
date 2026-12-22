'use client';

import type { Ball } from '@krikbuzz/shared';
import { Slab } from '@/components/Slab';
import { dismissal, outcome, whoToWhom } from '@/lib/feed';
import { useMatch, useRetry } from '@/lib/match';

/** The lower third: who bowled to whom and what came of it. It wipes in again for every ball. */
export function Strap(props: {
  replay: Ball | null;
  onLive: () => void;
  /** The call is up in giant letters, so the strap only adds the names. */
  called: boolean;
}) {
  const { replay, onLive, called } = props;
  const last = useMatch((state) => state.balls.at(-1));
  const phase = useMatch((state) => state.connection.phase);
  const started = useMatch((state) => (state.summary?.lastSeq ?? 0) > 0);
  const retry = useRetry();
  const ball = replay ?? last;

  if (!ball) {
    const stuck = phase === 'reconnecting' || phase === 'offline';
    const waiting = started ? 'Catching up' : 'First ball coming up';
    return (
      <div className="strap">
        <Slab className="bg-on px-4 py-2 font-semibold text-field">
          {stuck ? "Can't reach the match. Retrying." : waiting}
        </Slab>
        {phase === 'reconnecting' && (
          <button type="button" onClick={retry} className="button mt-1 min-h-11!">
            <span>Try now</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="strap">
      <div key={`${ball.seq}${replay ? 'r' : ''}`} className="flex flex-col items-start">
        {!called && (
          <Slab className="wipe-right bg-on px-4 py-1.5 text-2xl text-field big">
            {outcome(ball)}
          </Slab>
        )}
        <Slab className="wipe-right bg-sheet px-4 py-1.5 font-semibold text-ink">
          {replay && `Ball ${ball.display}. `}
          {dismissal(ball) ?? whoToWhom(ball)}
        </Slab>
      </div>
      {replay && (
        <button
          type="button"
          onClick={onLive}
          // level with the outcome, which is short, and never over the names
          className="button absolute top-0 right-4 min-h-11!"
        >
          <span>Back to live</span>
        </button>
      )}
    </div>
  );
}
