'use client';

import type { Ball } from '@krikbuzz/shared';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Brand } from '@/components/Brand';
import { FitText } from '@/components/FitText';
import { Menu } from '@/components/Menu';
import { ScoreShift } from '@/components/StageShift';
import { useMatch } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import type { Plan } from '@/lib/stage/delivery';
import { scorelineOf } from '@/lib/store';
import { worldOf } from '@/lib/teams';
import { ConnectionButton } from './Connection';
import { LazyPlay } from './LazyPlay';
import { Strap } from './Strap';

const SHOUTS = { four: 'FOUR', six: 'SIX', out: 'OUT', wide: 'WIDE', noball: 'NO BALL' };

export interface Sides {
  batting: string;
  bowling: string;
}

/**
 * The match, played in front of you, with the score standing between the crowd and the players.
 * The words are here and come from the server. The drawing is in Play and follows them.
 */
export function Stage(props: {
  matchId: string;
  sides: Sides;
  /** Scrolled out of sight, so drawing would only waste battery. */
  hidden: boolean;
  /** An old ball to show again, or null for the live match. */
  replay: Ball | null;
  onReplayEnd: () => void;
}) {
  const { matchId, sides, hidden, replay, onReplayEnd } = props;
  const [call, setCall] = useState<Plan | null>(null);
  const still = useStill();
  const line = useMatch(useShallow(scorelineOf));
  // the score is simply there when the page opens; digits that change after that slam in
  const playing = useMatch((state) => state.animate);

  const score = line ? `${line.score.runs}/${line.score.wickets}` : null;
  const shout = call?.call ? SHOUTS[call.call] : null;
  // a wicket turns the stage over to the side that took it
  const flooded = call?.call === 'out';

  return (
    <div
      className="stage bg-field text-on"
      style={flooded ? worldOf(sides.bowling, sides.batting) : undefined}
    >
      <LazyPlay
        sides={sides}
        hidden={hidden}
        replay={replay}
        onReplayEnd={onReplayEnd}
        onCall={setCall}
      />

      <div className="stage-top">
        <Brand />
        <div className="flex items-center gap-1">
          <ConnectionButton />
          <Menu />
        </div>
      </div>

      <div className="stage-score">
        {line && (
          <p className="mb-2 flex items-baseline justify-between text-[clamp(1.1rem,5cqh,2rem)] big">
            <span>
              {sides.batting}
              <span className="sr-only"> batting against {sides.bowling}</span>
            </span>
            <span className="big-narrow">{line.score.overs} overs</span>
          </p>
        )}
        <h1 className="sr-only">
          {line ? `${sides.batting} ${line.score.runs} for ${line.score.wickets}` : 'Live match'}
        </h1>
        {/* the call and the score take turns in the same window, so the new score arrives fresh */}
        <ScoreShift matchId={matchId}>
          <div>
            {shout ? (
              <FitText key={`call-${call!.ball.seq}`} text={shout} size={54} />
            ) : (
              score && <FitText key="score" text={score} size={54} still={still || !playing} />
            )}
          </div>
        </ScoreShift>
      </div>

      <Strap replay={replay} onLive={onReplayEnd} called={shout !== null} />
    </div>
  );
}
