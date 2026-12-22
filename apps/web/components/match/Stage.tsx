'use client';

import type { Ball } from '@krikbuzz/shared';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Brand } from '@/components/Brand';
import { FitText } from '@/components/FitText';
import { Menu } from '@/components/Menu';
import { ScoreShift } from '@/components/StageShift';
import { useMatch, useOnBall } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import type { Plan } from '@/lib/stage/delivery';
import { StagePlayer } from '@/lib/stage/player';
import { scorelineOf } from '@/lib/store';
import { coloursOf, worldOf } from '@/lib/teams';
import { ConnectionButton } from './Connection';
import { Strap } from './Strap';

const SHOUTS = { four: 'FOUR', six: 'SIX', out: 'OUT', wide: 'WIDE', noball: 'NO BALL' };

export interface Sides {
  batting: string;
  bowling: string;
}

/**
 * The match, played in front of you. Two canvases with the score standing between them: the crowd
 * and outfield behind it, the players in front of it.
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
  const frame = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const player = useRef<StagePlayer>(null);
  const [call, setCall] = useState<Plan | null>(null);
  const still = useStill();
  const viewers = useMatch((state) => state.viewers);
  const line = useMatch(useShallow(scorelineOf));
  // the score is simply there when the page opens; digits that change after that slam in
  const playing = useMatch((state) => state.animate);

  // Layout effects, because React holds ordinary ones back until the page shift is over. The
  // first picture has to be on the canvas before the poster starts to wipe away.
  useLayoutEffect(() => {
    const stage = new StagePlayer(back.current!, front.current!, setCall);
    player.current = stage;
    return () => stage.stop();
  }, []);

  useLayoutEffect(() => {
    player.current?.setTeams(coloursOf(sides.batting), coloursOf(sides.bowling));
  }, [sides]);
  useLayoutEffect(() => player.current?.setStill(still), [still]);
  // it has no size until here, so everything above costs nothing and this draws the one picture
  useLayoutEffect(() => {
    const box = frame.current!;
    const fill = () => player.current?.resize(box.clientWidth, box.clientHeight);
    fill();
    const resize = new ResizeObserver(fill);
    resize.observe(box);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    if (player.current) player.current.fans = viewers ?? 0;
  }, [viewers]);
  useLayoutEffect(() => {
    if (hidden) player.current?.stop();
    else player.current?.start();
  }, [hidden]);

  const endReplay = useEffectEvent(onReplayEnd);
  useEffect(() => {
    if (replay) player.current?.replay(replay, () => endReplay());
    else player.current?.stopReplay();
  }, [replay]);

  useOnBall((ball) => player.current?.bowl(ball));

  const score = line ? `${line.score.runs}/${line.score.wickets}` : null;
  const shout = call?.call ? SHOUTS[call.call] : null;
  // a wicket turns the stage over to the side that took it
  const flooded = call?.call === 'out';

  return (
    <div
      ref={frame}
      className="stage bg-field text-on"
      style={flooded ? worldOf(sides.bowling, sides.batting) : undefined}
    >
      <canvas ref={back} aria-hidden className="absolute inset-0 size-full" />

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

      <canvas ref={front} aria-hidden className="absolute inset-0 size-full" />

      <Strap replay={replay} onLive={onReplayEnd} called={shout !== null} />
    </div>
  );
}
