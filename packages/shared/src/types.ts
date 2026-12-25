import type { Bucket } from './predictions';

/** Here and not with the schemas, so the browser can have it without downloading Zod. */
export const MAX_CHAT_LENGTH = 280;

// Wire types. The REST ball and the WebSocket ball are the same object.

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped';
export type BallEvent =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wide'
  | 'noball'
  | 'bye'
  | 'legbye'
  | 'wicket';

export interface Extra {
  type: ExtraType;
  runs: number;
}

export interface Wicket {
  kind: WicketKind;
  playerOut: string;
  fielder: string | null;
}

/** angleDeg is clockwise from straight past the bowler; distance 1.0 is the rope. */
export interface Shot {
  angleDeg: number;
  distance: number;
}

/** What physically happened on one delivery. Everything else about a ball follows from it. */
export interface Delivery {
  runsBat: number;
  extra: Extra | null;
  wicket: Wicket | null;
  shot: Shot | null;
}

export interface Score {
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  target: number | null;
  requiredRate: number | null;
  ballsLeft: number;
}

/** A ball as the engine produces it: no seq or timestamps until it is stored. */
export interface EngineBall extends Delivery {
  matchId: string;
  instance: number;
  innings: 1 | 2;
  /** 0-based, so a ball shown as 15.3 has over 15. */
  over: number;
  /** Legal balls bowled in this over once this delivery is counted, 0 to 6. */
  ballInOver: number;
  display: string;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  isLegal: boolean;
  isFreeHit: boolean;
  score: Score;
  event: BallEvent;
}

export interface Ball extends EngineBall {
  type: 'ball';
  seq: number;
  commentary: string | null;
  /** So the page can say which lines an AI wrote. */
  commentarySource: CommentarySource | null;
  /** Server clock at broadcast, ms since epoch. */
  sentAt: number;
}

export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed';

export interface MatchSummary {
  id: string;
  title: string;
  status: MatchStatus;
  instance: number;
  teams: { a: string; b: string };
  battingTeam: string;
  innings: 1 | 2;
  score: Score;
  /** What the side batting second is chasing. Null while the first innings is on. */
  firstInnings: Score | null;
  target: number | null;
  lastSeq: number;
  /** How often a ball is bowled, and whether an admin has stopped it for a moment. */
  ballMs: number;
  paused: boolean;
  result: string | null;
  /** The over that can be predicted now, so nobody has to guess which one is open. */
  predictionWindow: { innings: 1 | 2; over: number; locksWhen: string };
}

export type Role = 'fan' | 'admin';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface Prediction {
  id: number;
  matchId: string;
  instance: number;
  innings: 1 | 2;
  over: number;
  bucket: Bucket;
  /** Null until the over has finished. */
  points: number | null;
  createdAt: string;
}

export interface LeaderboardRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  predictions: number;
  exact: number;
}

export interface ChatMessage {
  id: number;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

/** Where a line of commentary came from: a model, or our own phrases when no model was free. */
export type CommentarySource = 'llm' | 'template';

/** Every server message except `ball`. None of them has a top-level `seq`. */
export type ServerEvent =
  | {
      type: 'hello';
      matchId: string;
      serverTime: number;
      lastSeq: number;
      instance: number;
      protocol: 1;
    }
  | { type: 'replay_done'; upToSeq: number; replayed: number }
  | { type: 'resync'; instance: number; fromSeq: number }
  | {
      type: 'innings_end';
      instance: number;
      innings: 1 | 2;
      runs: number;
      wickets: number;
      overs: string;
    }
  | { type: 'match_end'; instance: number; result: string }
  | { type: 'innings_summary'; instance: number; innings: 1 | 2; highlights: string[] }
  | { type: 'commentary'; ballSeq: number; text: string; source: CommentarySource }
  | {
      type: 'over_result';
      instance: number;
      innings: 1 | 2;
      over: number;
      runs: number;
      bucket: Bucket;
    }
  | { type: 'leaderboard'; instance: number; top: LeaderboardRow[] }
  | ({ type: 'chat' } & ChatMessage)
  | { type: 'status'; viewers: number }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'closing'; code: number; reason: string };

export type ServerMessage = Ball | ServerEvent;
