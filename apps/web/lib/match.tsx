'use client';

import type { Ball } from '@krikbuzz/shared';
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import type { Snapshot } from './api';
import { keepSaved, savedMatch } from './saved';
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
  snapshot: Snapshot | null;
  /** False for a page that shows the score, but is not where people watch the match. */
  watching?: boolean;
  children: ReactNode;
}) {
  const { matchId, snapshot, watching, children } = props;
  const [context] = useState<MatchContext>(() => {
    const store = createMatchStore(snapshot);
    return { matchId, store, socket: new MatchSocket(matchId, store, watching) };
  });

  useEffect(() => {
    const { store, socket } = context;
    // without a connection the page is an old one, and what this device saw last is newer
    const saved = savedMatch(matchId);
    if (saved && saved.balls.at(-1)!.seq > store.getState().lastSeq) store.getState().load(saved);
    const stopSaving = keepSaved(matchId, store);
    socket.start();
    return () => {
      socket.stop();
      stopSaving();
    };
  }, [context, matchId]);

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

/** Runs for each ball the instant it arrives live, once it is on the card. Replays are skipped. */
export function useOnBall(listener: (ball: Ball, state: MatchState) => void): void {
  const { store } = useMatchContext();
  const onBall = useEffectEvent(listener);
  useEffect(
    () =>
      store.subscribe((now, before) => {
        const ball = now.balls.at(-1);
        if (ball && now.animate && now.lastSeq > before.lastSeq) onBall(ball, now);
      }),
    [store],
  );
}
