'use client';

import type { Ball, MatchSummary } from '@krikbuzz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Footer } from '@/components/Footer';
import { StageShift } from '@/components/StageShift';
import { MatchProvider, useMatch } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import { scorelineOf } from '@/lib/store';
import { worldOf } from '@/lib/teams';
import { usePageColour } from '@/lib/usePageColour';
import { Announcer } from './Announcer';
import { BallLog } from './BallLog';
import { Chase } from './Chase';
import { Crease } from './Crease';
import { Overs } from './Overs';
import { OverTiles } from './OverTiles';
import { ScoreBug } from './ScoreBug';
import { Scorecard } from './Scorecard';
import { Stage, type Sides } from './Stage';
import { COVERED_MS, Stinger } from './Stinger';
import { WagonWheel } from './WagonWheel';

export function MatchCentre(props: { matchId: string; summary: MatchSummary | null }) {
  return (
    <MatchProvider {...props}>
      <Match matchId={props.matchId} />
    </MatchProvider>
  );
}

/** Same width as the two columns in globals.css. */
const SIDE_BY_SIDE = '(min-width: 1024px)';

const BEFORE_THE_TOSS: Sides = { batting: 'HAW', bowling: 'PAN' };

/** Whose colours the page wears. They change behind the stinger, not in front of everybody. */
function useSides() {
  const line = useMatch(useShallow(scorelineOf));
  const still = useStill();
  const batting = line?.batting;
  const bowling = line?.bowling;
  const [sides, setSides] = useState<Sides>(
    batting && bowling ? { batting, bowling } : BEFORE_THE_TOSS,
  );

  useEffect(() => {
    if (!batting || !bowling) return;
    if (batting === sides.batting && bowling === sides.bowling) return;
    const timer = setTimeout(() => setSides({ batting, bowling }), still ? 0 : COVERED_MS);
    return () => clearTimeout(timer);
  }, [batting, bowling, sides, still]);

  usePageColour(sides.batting);
  return sides;
}

function Match({ matchId }: { matchId: string }) {
  const sides = useSides();
  const [replay, setReplay] = useState<Ball | null>(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const still = useStill();

  // on a phone the page slides over the stage; notice when it has covered it
  useEffect(() => {
    const watcher = new IntersectionObserver(
      ([entry]) => setScrolledPast(!entry!.isIntersecting && entry!.boundingClientRect.top < 0),
      { rootMargin: '-72px 0px 0px 0px' },
    );
    watcher.observe(top.current!);
    return () => watcher.disconnect();
  }, []);

  const watch = useCallback(
    (ball: Ball) => {
      setReplay(ball);
      // side by side, the stage is already in view and the fan keeps their place in the list
      if (matchMedia(SIDE_BY_SIDE).matches) return;
      scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' });
    },
    [still],
  );
  const backToLive = useCallback(() => setReplay(null), []);

  return (
    <div style={worldOf(sides.batting, sides.bowling)} className="bg-field text-ink">
      <a href="#log-title" className="skip-link">
        Skip to live feed
      </a>
      <Announcer />
      <ScoreBug show={scrolledPast} />
      <main className="match">
        <StageShift matchId={matchId}>
          <div className="match-stage">
            <Stage
              matchId={matchId}
              sides={sides}
              hidden={scrolledPast}
              replay={replay}
              onReplayEnd={backToLive}
            />
          </div>
        </StageShift>
        <div className="match-page">
          <div ref={top} aria-hidden className="absolute top-0 h-px w-full lg:hidden" />
          <OverTiles />
          <div className="pt-5">
            <Crease />
          </div>
          <Chase />
          <BallLog onReplay={watch} />
          <WagonWheel />
          <Overs />
          <Scorecard />
          <Footer />
        </div>
      </main>
      <InningsStinger />
    </div>
  );
}

/** Plays once for every innings after the one the fan arrived in. */
function InningsStinger() {
  const line = useMatch(useShallow(scorelineOf));
  const innings = useMatch((state) => {
    const last = state.balls.at(-1) ?? state.summary;
    return last ? `${last.instance}-${last.innings}` : null;
  });
  const [first, setFirst] = useState(innings);
  if (first === null && innings !== null) setFirst(innings);
  if (!line || innings === first || first === null) return null;

  const { batting, bowling, score } = line;
  const text = score.target ? `need ${score.target} to win` : `bat first against ${bowling}`;
  return <Stinger key={innings} sides={{ batting, bowling }} line={text} />;
}
