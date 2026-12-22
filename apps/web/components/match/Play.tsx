'use client';

import type { Ball } from '@krikbuzz/shared';
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useMatch, useOnBall } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import type { Plan } from '@/lib/stage/delivery';
import { StagePlayer } from '@/lib/stage/player';
import type { Sides } from './Stage';

/**
 * The drawn half of the stage. Two canvases with room for the score between them: the crowd and
 * outfield behind it, the players in front of it.
 */
export function Play(props: {
  sides: Sides;
  hidden: boolean;
  replay: Ball | null;
  onReplayEnd: () => void;
  /** The umpire has signalled, or has put his arms down again. */
  onCall: (call: Plan | null) => void;
}) {
  const { sides, hidden, replay, onReplayEnd, onCall } = props;
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const player = useRef<StagePlayer>(null);
  const still = useStill();
  const viewers = useMatch((state) => state.viewers);

  // Layout effects, because React holds ordinary ones back until the page shift is over. The
  // first picture has to be on the canvas before the poster starts to wipe away.
  useLayoutEffect(() => {
    const stage = new StagePlayer(back.current!, front.current!, onCall);
    player.current = stage;
    return () => stage.stop();
  }, [onCall]);

  useLayoutEffect(() => {
    player.current?.setTeams(sides.batting, sides.bowling);
  }, [sides]);
  useLayoutEffect(() => player.current?.setStill(still), [still]);
  // it has no size until here, so everything above costs nothing and this draws the one picture
  useLayoutEffect(() => {
    const box = back.current!;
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

  return (
    <>
      <canvas ref={back} aria-hidden className="absolute inset-0 size-full" />
      <canvas ref={front} aria-hidden className="absolute inset-0 z-2 size-full" />
    </>
  );
}
