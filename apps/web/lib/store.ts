import {
  addBall,
  emptyScorecard,
  type Ball,
  type MatchSummary,
  type Score,
  type Scorecard,
} from '@krikbuzz/shared';
import { createStore } from 'zustand/vanilla';

/** Two matches' worth. Older balls drop off so a tab left open all day stays small. */
const MAX_BALLS = 600;

export type Phase = 'connecting' | 'live' | 'catching-up' | 'reconnecting' | 'offline' | 'missing';

export interface Connection {
  phase: Phase;
  /** Balls missed while away, shown while catching up. */
  missed: number;
  /** When the next attempt is due, ms since epoch. */
  retryAt: number | null;
  /** Median delivery time of recent balls. */
  latencyMs: number | null;
  slowestMs: number | null;
}

export interface MatchState {
  /** From the server's first render, so there is a real score before the socket opens. */
  summary: MatchSummary | null;
  /** Oldest first. May include the end of the previous match. */
  balls: Ball[];
  /** One card per innings of the current match, built from the balls. */
  cards: Scorecard[];
  lastSeq: number;
  lastBallAt: number | null;
  /** True once the newest ball arrived live. Replayed balls do not animate. */
  animate: boolean;
  viewers: number | null;
  connection: Connection;
  addBalls: (incoming: Ball[], options?: { live?: boolean }) => void;
  startOver: () => void;
  setViewers: (viewers: number) => void;
  setConnection: (change: Partial<Connection>) => void;
}

export type MatchStore = ReturnType<typeof createMatchStore>;

export function createMatchStore(summary: MatchSummary | null) {
  return createStore<MatchState>((set) => ({
    summary,
    balls: [],
    cards: [],
    lastSeq: 0,
    lastBallAt: null,
    animate: false,
    viewers: null,
    connection: {
      phase: 'connecting',
      missed: 0,
      retryAt: null,
      latencyMs: null,
      slowestMs: null,
    },

    /** Anything already seen is skipped, so a ball can never count twice. */
    addBalls: (incoming, { live = false } = {}) =>
      set((state) => {
        const fresh = incoming.filter((ball) => ball.seq > state.lastSeq);
        const last = fresh.at(-1);
        if (!last) return state;
        return {
          balls: [...state.balls, ...fresh].slice(-MAX_BALLS),
          cards: fresh.reduce(scoreBall, structuredClone(state.cards)),
          lastSeq: last.seq,
          lastBallAt: last.sentAt,
          animate: live,
        };
      }),

    startOver: () => set({ balls: [], cards: [], lastSeq: 0 }),
    setViewers: (viewers) => set({ viewers }),
    setConnection: (change) =>
      set(({ connection }) => ({ connection: { ...connection, ...change } })),
  }));
}

/** Adds a ball to the right innings card. The first ball of a new match clears the old cards. */
function scoreBall(cards: Scorecard[], ball: Ball): Scorecard[] {
  const sameMatch = cards.filter((card) => card.instance === ball.instance);
  let card = sameMatch.find((c) => c.innings === ball.innings);
  if (!card) {
    card = emptyScorecard(ball);
    sameMatch.push(card);
  }
  addBall(card, ball);
  return sameMatch;
}

export interface Scoreline {
  score: Score;
  innings: 1 | 2;
  batting: string;
  bowling: string;
}

/** What the scoreboard shows: the newest ball, or the server's summary until one arrives. */
export function scorelineOf({ balls, summary }: MatchState): Scoreline | null {
  const last = balls.at(-1);
  if (last) {
    const { score, innings, battingTeam: batting, bowlingTeam: bowling } = last;
    return { score, innings, batting, bowling };
  }
  if (!summary) return null;
  const { score, innings, battingTeam: batting, teams } = summary;
  return { score, innings, batting, bowling: teams.a === batting ? teams.b : teams.a };
}
