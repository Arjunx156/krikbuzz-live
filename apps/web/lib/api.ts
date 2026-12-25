import type {
  Ball,
  Bucket,
  ChatMessage,
  LeaderboardRow,
  MatchSummary,
  Prediction,
  PublicUser,
  SimulateBody,
} from '@krikbuzz/shared';
import { API_URL } from './config';
import { useSession } from './session';

/** Longer than any request should take, and short enough that nobody stares at a dead page. */
const TIMEOUT_MS = 10_000;
/** A model on a slow evening takes longer, and the server gives it up to ten seconds. */
const ASK_TIMEOUT_MS = 14_000;

/** An error the server explained. `message` is written for people. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
    /** Set when the answer was "slow down". */
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, token, signal = AbortSignal.timeout(TIMEOUT_MS) } = options;
  let response: Response;
  let json: unknown;
  try {
    response = await fetch(API_URL + path, {
      method,
      cache: 'no-store',
      signal,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // The connection can still break halfway through the answer, and half an answer is none. An
    // error may come without a body we can read: its status says enough.
    json = await response.json().catch((broken: unknown) => {
      if (response.ok) throw broken;
      return {};
    });
  } catch {
    throw new ApiError(0, 'unreachable', "Can't reach the server. Check your connection.");
  }
  if (response.ok) return json as T;
  if (response.status === 401 && token) {
    useSession.getState().logOut();
    throw new ApiError(401, 'expired', 'Your login has run out. Log in again, or play as a guest.');
  }
  const problem = json as {
    error?: string;
    message?: string;
    field?: string;
    retryAfterMs?: number;
  };
  throw new ApiError(
    response.status,
    problem.error ?? 'unknown',
    problem.message ?? 'Something broke on our side. Try again.',
    problem.field,
    problem.retryAfterMs,
  );
}

export const getMatches = (signal?: AbortSignal) =>
  api<{ matches: MatchSummary[] }>('/api/matches', { signal }).then((r) => r.matches);

const matchPath = (matchId: string, what: string) => `/api/matches/${matchId}/${what}`;

/** Everything a page needs to draw a match. */
export interface Snapshot {
  match: MatchSummary;
  /** Every side in batting order. Not there in a match that this device saved long ago. */
  squads?: Record<string, string[]>;
  /** Every ball of this match, and the last few of the one before. */
  balls: Ball[];
  /** Three lines about each innings that has already finished. */
  highlights: { instance: number; innings: 1 | 2; highlights: string[] }[];
}

export const getSnapshot = (matchId: string, signal?: AbortSignal) =>
  api<Snapshot>(matchPath(matchId, 'snapshot'), { signal });

export const getLeaderboard = (matchId: string) =>
  api<{ leaderboard: LeaderboardRow[] }>(matchPath(matchId, 'leaderboard')).then(
    (r) => r.leaderboard,
  );

export const getPredictions = (matchId: string, token: string) =>
  api<{ predictions: Prediction[] }>(matchPath(matchId, 'predictions'), { token }).then(
    (r) => r.predictions,
  );

export const predict = (
  matchId: string,
  body: { innings: 1 | 2; over: number; bucket: Bucket },
  token: string,
) =>
  api<{ prediction: Prediction }>(matchPath(matchId, 'predictions'), {
    method: 'POST',
    body,
    token,
  }).then((r) => r.prediction);

export const getChat = (matchId: string) =>
  api<{ messages: ChatMessage[] }>(matchPath(matchId, 'chat')).then((r) => r.messages);

export const sendChat = (matchId: string, text: string, token: string) =>
  api<{ message: ChatMessage }>(matchPath(matchId, 'chat'), {
    method: 'POST',
    body: { text },
    token,
  }).then((r) => r.message);

export interface Answer {
  answer: string;
  refused: boolean;
  /** The lookups the answer was built from. */
  sources: { tool: string; args: Record<string, unknown>; result: unknown }[];
  /** The ball the answer was true at, such as "15.3". */
  asOf: string | null;
}

export const ask = (matchId: string, question: string, token: string) =>
  api<Answer>(matchPath(matchId, 'ask'), {
    method: 'POST',
    body: { question },
    token,
    signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
  });

/** What the browser needs to ask its push service for an address. */
export const getPushKey = () => api<{ key: string }>('/api/push/key').then((r) => r.key);

/** Answers with the last match the alerts are for. */
export const startAlerts = (matchId: string, subscription: PushSubscription) =>
  api<{ untilInstance: number }>('/api/push/subscribe', {
    method: 'POST',
    body: { matchId, subscription },
  }).then((r) => r.untilInstance);

export const stopAlerts = (endpoint: string) =>
  api<{ ok: true }>('/api/push/subscribe', { method: 'DELETE', body: { endpoint } });

export interface Session {
  token: string;
  user: PublicUser;
}

export const login = (body: { email: string; password: string }) =>
  api<Session>('/api/auth/login', { method: 'POST', body });

export const signup = (body: { name: string; email: string; password: string }) =>
  api<Session>('/api/auth/signup', { method: 'POST', body });

/** An account with a made-up name, for somebody who only wants to play. */
export const becomeGuest = () => api<Session>('/api/auth/guest', { method: 'POST' });

export interface SimState {
  status: 'live' | 'completed';
  instance: number;
  innings: 1 | 2;
  lastSeq: number;
  ballMs: number;
  paused: boolean;
  lastBallAgoMs: number | null;
}

interface Percentiles {
  p50: number | null;
  p95: number | null;
}

/** What `GET /api/status` answers. */
export interface ServerStatus {
  uptimeS: number;
  region: string;
  nodeVersion: string;
  commit: string;
  memoryMb: number;
  sim: SimState;
  ws: {
    connected: number;
    peak: number;
    replaysServed: number;
    replayBallsServed: number;
    slowConsumerCloses: number;
  };
  latency: { broadcastLoopMs: Percentiles; tickToSendMs: Percentiles };
  db: {
    insertMs: Percentiles;
    persistFailures: number;
    writeConflicts: number;
    tickOverruns: number;
  };
  chat: { messages: number; rateLimited: number };
  ai: {
    commentary: { llm: number; template: number; rejected: number };
    ask: { answered: number; refused: number; rejected: number };
    moderation: { allowed: number; blocked: number; failsafe: number };
    providers: {
      name: string;
      model: string;
      calls: number;
      rateLimited: number;
      failures: number;
      latencyMs: Percentiles;
    }[];
  };
}

export const getStatus = (signal?: AbortSignal) => api<ServerStatus>('/api/status', { signal });

export const simulate = (matchId: string, action: SimulateBody, token: string) =>
  api<{ ok: true; state: SimState }>(`/api/matches/${matchId}/simulate`, {
    method: 'POST',
    body: action,
    token,
  });
