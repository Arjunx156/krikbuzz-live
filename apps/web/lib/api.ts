import type { Ball, MatchSummary, PublicUser, SimulateBody } from '@krikbuzz/shared';
import { API_URL } from './config';

/** An error the server explained. `message` is written for people. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

interface Options {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, token, signal } = options;
  let response: Response;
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
  } catch {
    throw new ApiError(0, 'unreachable', "Can't reach the server. Check your connection.");
  }
  const json: unknown = await response.json().catch(() => ({}));
  if (response.ok) return json as T;
  const problem = json as { error?: string; message?: string; field?: string };
  throw new ApiError(
    response.status,
    problem.error ?? 'unknown',
    problem.message ?? 'Something broke on our side. Try again.',
    problem.field,
  );
}

export const getMatches = (signal?: AbortSignal) =>
  api<{ matches: MatchSummary[] }>('/api/matches', { signal }).then((r) => r.matches);

export const getBalls = (matchId: string, since: number) =>
  api<{ balls: Ball[] }>(`/api/matches/${matchId}/balls?since=${since}`).then((r) => r.balls);

export interface Session {
  token: string;
  user: PublicUser;
}

export const login = (body: { email: string; password: string }) =>
  api<Session>('/api/auth/login', { method: 'POST', body });

export const signup = (body: { name: string; email: string; password: string }) =>
  api<Session>('/api/auth/signup', { method: 'POST', body });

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
}

export const getStatus = (signal?: AbortSignal) => api<ServerStatus>('/api/status', { signal });

export const simulate = (matchId: string, action: SimulateBody, token: string) =>
  api<{ ok: true; state: SimState }>(`/api/matches/${matchId}/simulate`, {
    method: 'POST',
    body: action,
    token,
  });
