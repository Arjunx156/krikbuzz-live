'use client';

import type { Ball, MatchSummary } from '@krikbuzz/shared';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import { createMatchStore, type MatchState, type MatchStore } from './store';
import { MatchSocket } from './ws';

interface MatchContext {
  matchId: string;
  store: MatchStore;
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
    return { matchId, store, socket: new MatchSocket(matchId, store) };
  });

  useEffect(() => {
    context.socket.start();
    return () => context.socket.stop();
  }, [context]);

  return <Context value={context}>{children}</Context>;
}

function useMatchContext(): MatchContext {
  const context = useContext(Context);
  if (!context) throw new Error('this needs a MatchProvider above it');
  return context;
}

export const useMatchId = () => useMatchContext().matchId;

/** Pick only what a component shows, so a ball does not re-render the whole page. */
export function useMatch<T>(pick: (state: MatchState) => T): T {
  return useStore(useMatchContext().store, pick);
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
