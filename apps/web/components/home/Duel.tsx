'use client';

import type { MatchSummary } from '@krikbuzz/shared';
import { useEffect, useRef } from 'react';
import { getBalls } from '@/lib/api';
import { loadPlay } from '@/components/match/LazyPlay';
import { useStill } from '@/lib/prefs';
import { plan, type Plan } from '@/lib/stage/delivery';
import { drawDuel, POSTER_STILL_AT } from '@/lib/stage/duel';
import { coloursOf } from '@/lib/teams';

/** The poster replays the last few real balls of the match, over and over. */
const REEL = 12;
const GAP = 2500;
const RUN_IN = 900;

export function Duel({ match, bowling }: { match: MatchSummary; bowling: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  const { id, instance, battingTeam } = match;
  const lastSeq = useRef(match.lastSeq);

  useEffect(() => {
    const element = canvas.current!;
    const pen = element.getContext('2d')!;
    const poster = {
      width: 0,
      height: 0,
      ledge: 0,
      batting: coloursOf(battingTeam),
      bowling: coloursOf(bowling),
    };
    let reel: Plan[] = [];
    let frame = 0;
    let start = performance.now() + RUN_IN;

    const draw = (now: number) => {
      if (reel.length === 0 || poster.width === 0) return;
      const since = now - start;
      const shot = reel[Math.max(0, Math.floor(since / GAP)) % reel.length]!;
      if (still) drawDuel(pen, poster, shot, POSTER_STILL_AT, Infinity);
      // before the first ball, count up to it so the bowler is already running
      else drawDuel(pen, poster, shot, since < 0 ? GAP + since : since % GAP, GAP);
    };
    const tick = (now: number) => {
      draw(now);
      frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      const density = Math.min(devicePixelRatio, 2);
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      pen.setTransform(density, 0, 0, density, 0, 0);
      const name = element.parentElement!.querySelector<HTMLElement>('.poster-away-text')!;
      Object.assign(poster, { width, height, ledge: name.offsetTop });
      draw(performance.now());
    });
    resize.observe(element);

    // no drawing while the poster is scrolled away
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry!.isIntersecting && !still) frame = requestAnimationFrame(tick);
    });
    watcher.observe(element);

    getBalls(id, Math.max(0, lastSeq.current - REEL))
      .then((balls) => {
        reel = balls.filter((ball) => ball.instance === instance).map(plan);
        start = performance.now() + RUN_IN;
        draw(start);
      })
      // the poster still works as a poster without its players
      .catch(() => undefined)
      // whoever is looking at a poster is one tap from the match
      .finally(() => void loadPlay());

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watcher.disconnect();
    };
  }, [id, instance, battingTeam, bowling, still]);

  return (
    <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
  );
}
