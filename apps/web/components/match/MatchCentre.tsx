'use client';

import { useEffect, useRef, useState } from 'react';
import { AskPanel } from '@/components/ask/AskPanel';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { Footer } from '@/components/Footer';
import { Leaderboard } from '@/components/predict/Leaderboard';
import { PredictPanel } from '@/components/predict/PredictPanel';
import type { Snapshot } from '@/lib/api';
import { MatchProvider, useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { Announcer } from './Announcer';
import { Feed } from './Feed';
import { NowCard } from './NowCard';
import { ScoreBar } from './ScoreBar';
import { Scoreboard } from './Scoreboard';
import { Scorecard } from './Scorecard';
import { SectionNav, type Section } from './SectionNav';

export function MatchCentre(props: { matchId: string; snapshot: Snapshot | null }) {
  return (
    <MatchProvider {...props}>
      <Match />
    </MatchProvider>
  );
}

function Match() {
  const batting = useMatch((state) => scorelineOf(state)?.batting ?? 'HAW');
  const bowling = useMatch((state) => scorelineOf(state)?.bowling ?? 'HAW');
  const [section, setSection] = useState<Section>('live');
  const [scrolledPast, setScrolledPast] = useState(false);
  const underScore = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) =>
      setScrolledPast(!entry!.isIntersecting && entry!.boundingClientRect.top <= 0),
    );
    watcher.observe(underScore.current!);
    return () => watcher.disconnect();
  }, []);

  const pick = (next: Section) => {
    setSection(next);
    scrollTo({ top: 0, behavior: 'instant' });
  };
  /** Hides a section on phones unless it is the chosen one. */
  const on = (...ids: Section[]) => (ids.includes(section) ? '' : 'max-lg:hidden');

  return (
    <div className="min-h-svh">
      <a href="#feed-title" className="skip-link">
        Skip to live feed
      </a>
      <Announcer />
      <Scoreboard small={section !== 'live'} />
      {/* takes no room of its own: it slides over the page once the big score is gone */}
      <div
        className={`sticky top-0 z-10 ${section === 'live' ? 'h-0' : 'lg:h-0'} ${scrolledPast || section !== 'live' ? '' : 'invisible'}`}
      >
        <div className={scrolledPast ? '' : 'lg:invisible'}>
          <ScoreBar />
        </div>
      </div>
      <div ref={underScore} aria-hidden />
      <main className="wrap grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[1.3fr_1fr_1fr] lg:gap-y-14">
        <h1 className="sr-only">
          {nameOf(batting)} v {nameOf(bowling)}
        </h1>
        <div className={`border-b border-line lg:col-span-3 ${on('live')}`}>
          <NowCard />
        </div>
        <div className={on('live')}>
          <Feed />
        </div>
        <div className={`grid grid-cols-1 content-start gap-14 ${on('predict', 'chat')}`}>
          <div className={on('predict')}>
            <PredictPanel />
          </div>
          <div className={on('chat')}>
            <ChatPanel />
          </div>
        </div>
        <div className={`grid grid-cols-1 content-start gap-14 ${on('ask', 'predict')}`}>
          <div className={on('ask')}>
            <AskPanel />
          </div>
          <div className={on('predict')}>
            <Leaderboard />
          </div>
        </div>
        <div className={`lg:col-span-3 ${on('card')}`}>
          <Scorecard />
        </div>
      </main>
      <div className={on('live', 'card')}>
        <Footer />
      </div>
      <SectionNav current={section} onPick={pick} />
    </div>
  );
}
