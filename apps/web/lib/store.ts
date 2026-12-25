import {
  addToCards,
  bucketOf,
  pointsFor,
  type Ball,
  type ChatMessage,
  type CommentarySource,
  type LeaderboardRow,
  type MatchSummary,
  type OverId,
  type Prediction,
  type Score,
  type Scorecard,
} from '@krikbuzz/shared';
import { createStore } from 'zustand/vanilla';
import type { Snapshot } from './api';
import type { Focus } from './focus';

/** Two matches' worth. Older balls drop off so a tab left open all day stays small. */
const MAX_BALLS = 600;
const MAX_CHAT = 100;

/** "12-1" is the first innings of match 12. */
export const inningsKey = (instance: number, innings: number) => `${instance}-${innings}`;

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
  /** Every side in batting order, by team code. */
  squads: Record<string, string[]>;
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
  /** Best first. Null until it has loaded. */
  leaderboard: LeaderboardRow[] | null;
  /** This fan's predictions, newest first. */
  mine: Prediction[];
  /** Oldest first. Null until it has loaded. */
  chat: ChatMessage[] | null;
  /** Three highlights for each finished innings, by inningsKey. */
  highlights: Record<string, string[]>;
  /** The over or the player somebody has picked. A new innings lets go of it. */
  focus: Focus | null;
  addBalls: (incoming: Ball[], options?: { live?: boolean }) => void;
  /** Puts a whole match in place of whatever was here. */
  load: (snapshot: Snapshot) => void;
  startOver: () => void;
  setViewers: (viewers: number) => void;
  addCommentary: (seq: number, text: string, source: CommentarySource) => void;
  setLeaderboard: (rows: LeaderboardRow[]) => void;
  /** The server's list, newest first. */
  setMine: (stored: Prediction[]) => void;
  forgetMine: () => void;
  addMine: (call: Prediction) => void;
  settleOver: (over: OverId, runs: number) => void;
  addChat: (messages: ChatMessage[]) => void;
  addHighlights: (key: string, lines: string[]) => void;
  setFocus: (focus: Focus | null) => void;
  setConnection: (change: Partial<Connection>) => void;
}

export type MatchStore = ReturnType<typeof createMatchStore>;

/** The part of the state that comes out of a snapshot. */
function matchFrom({ match, squads = {}, balls, highlights }: Snapshot) {
  const last = balls.at(-1);
  return {
    summary: match,
    squads,
    balls,
    cards: balls.reduce<Scorecard[]>(addToCards, []),
    lastSeq: last?.seq ?? 0,
    lastBallAt: last?.sentAt ?? null,
    animate: false,
    highlights: Object.fromEntries(
      highlights.map((done) => [inningsKey(done.instance, done.innings), done.highlights]),
    ),
  };
}
const NOTHING_YET = {
  summary: null,
  squads: {},
  balls: [],
  cards: [],
  lastSeq: 0,
  lastBallAt: null,
  animate: false,
  highlights: {},
};

/** With a snapshot, the first thing drawn is the whole match. */
export function createMatchStore(first: Snapshot | null) {
  return createStore<MatchState>((set) => ({
    ...(first ? matchFrom(first) : NOTHING_YET),
    viewers: null,
    connection: {
      phase: 'connecting',
      missed: 0,
      retryAt: null,
      latencyMs: null,
      slowestMs: null,
    },
    leaderboard: null,
    mine: [],
    chat: null,
    focus: null,

    /** Anything already seen is skipped, so a ball can never count twice. */
    addBalls: (incoming, { live = false } = {}) =>
      set((state) => {
        const fresh = incoming.filter((ball) => ball.seq > state.lastSeq);
        const last = fresh.at(-1);
        if (!last) return state;
        const before = state.balls.at(-1);
        const sameInnings = before?.innings === last.innings && before.instance === last.instance;
        return {
          balls: [...state.balls, ...fresh].slice(-MAX_BALLS),
          cards: fresh.reduce(addToCards, structuredClone(state.cards)),
          lastSeq: last.seq,
          lastBallAt: last.sentAt,
          animate: live,
          focus: sameInnings ? state.focus : null,
        };
      }),

    load: (snapshot) => set(matchFrom(snapshot)),
    startOver: () => set({ balls: [], cards: [], lastSeq: 0 }),
    setViewers: (viewers) => set({ viewers }),

    addCommentary: (seq, text, source) =>
      set(({ balls }) => ({
        balls: balls.map((ball) =>
          ball.seq === seq ? { ...ball, commentary: text, commentarySource: source } : ball,
        ),
      })),

    setLeaderboard: (leaderboard) => set({ leaderboard }),
    // a call that was made while the list was on its way is newer than all that is in it
    setMine: (stored) =>
      set(({ mine }) => ({
        mine: [...mine.filter(({ id }) => id > (stored[0]?.id ?? 0)), ...stored],
      })),
    forgetMine: () => set({ mine: [] }),
    addMine: (call) =>
      set(({ mine }) => ({ mine: [call, ...mine.filter(({ id }) => id !== call.id)] })),
    settleOver: ({ instance, innings, over }, runs) =>
      set(({ mine }) => ({
        mine: mine.map((p) =>
          p.instance === instance && p.innings === innings && p.over === over
            ? { ...p, points: pointsFor(p.bucket, bucketOf(runs)) }
            : p,
        ),
      })),

    /** History and live messages can overlap, so each id is kept once. */
    addChat: (messages) =>
      set(({ chat }) => {
        const byId = new Map([...(chat ?? []), ...messages].map((m) => [m.id, m]));
        return { chat: [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_CHAT) };
      }),
    addHighlights: (key, lines) =>
      set(({ highlights }) => ({ highlights: { ...highlights, [key]: lines } })),
    setFocus: (focus) => set({ focus }),
    setConnection: (change) =>
      set(({ connection }) => ({ connection: { ...connection, ...change } })),
  }));
}

export interface Scoreline {
  score: Score;
  innings: 1 | 2;
  batting: string;
  bowling: string;
}

/** What the scoreboard shows: the newest ball, or the server's summary until one arrives. */
export function scorelineOf({
  balls,
  summary,
}: Pick<MatchState, 'balls' | 'summary'>): Scoreline | null {
  const last = balls.at(-1);
  if (last) {
    const { score, innings, battingTeam: batting, bowlingTeam: bowling } = last;
    return { score, innings, batting, bowling };
  }
  if (!summary) return null;
  const { score, innings, battingTeam: batting, teams } = summary;
  return { score, innings, batting, bowling: teams.a === batting ? teams.b : teams.a };
}
