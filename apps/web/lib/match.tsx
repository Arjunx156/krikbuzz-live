'use client';

import type { Ball, MatchSummary } from '@krikbuzz/shared';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStill } from './prefs';
import { CONTACT } from './stage/delivery';
import { createMatchStore, type MatchState, type MatchStore } from './store';
import { MatchSocket } from './ws';

interface MatchContext {
  /** What we know. Updated the moment a message arrives. */
  store: MatchStore;
  /** What the page shows: the same thing, held back until bat meets ball on the stage. */
  shown: StoreApi<MatchState>;
  socket: MatchSocket;
}

const Context = createContext<MatchContext | null>(null);

/** One store and one connection for everything on the match page. */
export function MatchProvider(props: {
  matchId: string;
  summary: MatchSummary | null;
  children: ReactNode;
}) {
  const { matchId, summary, children } = props;
  const [context] = useState<MatchContext>(() => {
    const store = createMatchStore(summary);
    const shown = createStore(() => store.getState());
    return { store, shown, socket: new MatchSocket(matchId, store) };
  });
  const still = useStill();

  // a layout effect, so it connects while the page shift is still playing
  useLayoutEffect(() => {
    context.socket.start();
    return () => context.socket.stop();
  }, [context]);

  useEffect(() => {
    const { store, shown } = context;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // always copies the newest state, so however the timers fall nothing can be lost or reordered
    const show = () => shown.setState(store.getState());
    show();
    const stop = store.subscribe((now, before) => {
      const inTheAir = now.animate && now.lastSeq > before.lastSeq && !still && !document.hidden;
      if (!inTheAir) return show();
      timer = setTimeout(show, CONTACT);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [context, still]);

  return <Context value={context}>{children}</Context>;
}

function useMatchContext(): MatchContext {
  const context = useContext(Context);
  if (!context) throw new Error('this needs a MatchProvider above it');
  return context;
}

/** Pick only what a component shows, so a ball does not re-render the whole page. */
export function useMatch<T>(pick: (state: MatchState) => T): T {
  return useStore(useMatchContext().shown, pick);
}

/** Reconnects now instead of waiting for the next attempt. */
export const useRetry = () => useMatchContext().socket.wake;

/** Runs for each ball the instant it arrives live. Replayed balls are skipped. */
export function useOnBall(listener: (ball: Ball) => void): void {
  const { store } = useMatchContext();
  const onBall = useEffectEvent(listener);
  useEffect(
    () =>
      store.subscribe((now, before) => {
        const ball = now.balls.at(-1);
        if (ball && now.animate && now.lastSeq > before.lastSeq) onBall(ball);
      }),
    [store],
  );
}
