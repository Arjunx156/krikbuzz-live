'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AskPanel } from '@/components/ask/AskPanel';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { Footer } from '@/components/Footer';
import { Predictions } from '@/components/predict/Predictions';
import type { Snapshot } from '@/lib/api';
import { MatchProvider, useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { Announcer } from './Announcer';
import { Feed } from './Feed';
import { InningsChart } from './InningsChart';
import { ScoreBar } from './ScoreBar';
import { Scoreboard } from './Scoreboard';
import { Scorecard } from './Scorecard';
import { SectionLinks, SectionNav, type Section } from './SectionNav';
import { Strip } from './Strip';

export function MatchCentre(props: { matchId: string; snapshot: Snapshot | null }) {
  return (
    <MatchProvider {...props}>
      <Match />
    </MatchProvider>
  );
}

const isWide = () => matchMedia('(min-width: 64rem)').matches;

function Match() {
  const batting = useMatch((state) => scorelineOf(state)?.batting ?? 'HAW');
  const bowling = useMatch((state) => scorelineOf(state)?.bowling ?? 'HAW');
  const setFocus = useMatch((state) => state.setFocus);
  /** What a phone shows. */
  const [section, setSection] = useState<Section>('live');
  /** What a wide screen shows on the left. The rest is always there. */
  const [tab, setTab] = useState<'live' | 'card'>('live');
  const [scrolledPast, setScrolledPast] = useState(false);
  const underScore = useRef<HTMLDivElement>(null);
  const scoreBar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) =>
      setScrolledPast(!entry!.isIntersecting && entry!.boundingClientRect.top <= 0),
    );
    watcher.observe(underScore.current!);
    return () => watcher.disconnect();
  }, []);

  // the small score slides while you scroll. After a tap it is there, or gone, at once
  useLayoutEffect(() => {
    for (const slide of scoreBar.current!.getAnimations()) slide.finish();
  }, [section]);

  const pick = (next: Section) => {
    // drawn first, because the page cannot scroll to what is still hidden
    flushSync(() => {
      setSection(next);
      if (next === 'live' || next === 'card') setTab(next);
    });
    if (isWide()) document.getElementById(next)?.scrollIntoView();
    else scrollTo({ top: 0, behavior: 'instant' });
  };
  /** From a name on the scorecard to the ground, with only that batter's shots left on it. */
  const showShots = (batter: string) => {
    setFocus({ batter });
    setSection('live');
    scrollTo({ top: 0 });
  };
  const links = <SectionLinks onPick={pick} />;
  /** Hides a section on phones unless it is the chosen one. */
  const on = (...ids: Section[]) => (ids.includes(section) ? '' : 'max-lg:hidden');

  return (
    // the whole page wears the colours of the side that is batting
    <div className="min-h-svh" data-team={batting}>
      <a href="#live" className="skip-link">
        Skip to live feed
      </a>
      <Announcer />
      <div className="first-screen">
        <Scoreboard small={section !== 'live'} links={links} />
        <div ref={underScore} aria-hidden />
        <section aria-label="In the middle" className={`strip ${on('live')}`}>
          <Strip />
        </section>
      </div>
      <div
        ref={scoreBar}
        className="score-bar"
        data-shown={scrolledPast || undefined}
        data-always={section !== 'live' || undefined}
      >
        <ScoreBar links={links} />
      </div>
      <main className="wrap grid grid-cols-1 gap-x-10 lg:grid-cols-2 lg:pt-8 xl:grid-cols-[1fr_1.3fr] xl:gap-x-14">
        <h1 className="sr-only">
          {nameOf(batting)} v {nameOf(bowling)}
        </h1>
        <div className={on('live', 'card')}>
          <div className={`pt-3 pb-6 lg:pb-10 ${on('live')}`}>
            <InningsChart />
          </div>
          <div
            role="group"
            aria-label="Show"
            className="flex gap-6 border-b-2 border-line max-lg:hidden"
          >
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
                className="tab title text-2xl"
              >
                {label}
              </button>
            ))}
          </div>
          <div
            id="live"
            className={`below-tabs ${on('live')} ${tab === 'live' ? '' : 'lg:hidden'}`}
          >
            <Feed />
          </div>
          <div
            id="card"
            className={`below-tabs ${on('card')} ${tab === 'card' ? '' : 'lg:hidden'}`}
          >
            <Scorecard onShots={showShots} />
          </div>
        </div>
        <div className="beside grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div id="predict" className={`below-bar xl:col-span-2 ${on('predict')}`}>
            <Predictions />
          </div>
          <div id="chat" className={`below-bar ${on('chat')}`}>
            <ChatPanel />
          </div>
          <div id="ask" className={`below-bar ${on('ask')}`}>
            <AskPanel />
          </div>
        </div>
      </main>
      {/* a phone has the sections bar over the end of the page */}
      <div className={`mt-16 max-lg:pb-15 ${on('live', 'card')}`}>
        <Footer />
      </div>
      <SectionNav current={section} onPick={pick} />
    </div>
  );
}

const TABS = [
  ['live', 'Ball by ball'],
  ['card', 'Scorecard'],
] as const;
