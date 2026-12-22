import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../env';
import { Reservoir } from '../metrics/metrics';

// Groq and Gemini both speak the OpenAI chat format, so one small adapter covers them.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How much of a provider's allowance commentary may use. The rest is kept for people. */
const COMMENTARY_SHARE = 0.7;
const COOL_OFF_MS = 60_000;
const BAD_KEY_MS = 10 * MINUTE;

export type Purpose = 'commentary' | 'ask' | 'moderation' | 'summary';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolSpec {
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}

export interface LlmRequest {
  purpose: Purpose;
  messages: Message[];
  tools?: ToolSpec[];
  temperature: number;
  timeoutMs: number;
}

export interface LlmReply {
  text: string;
  toolCalls: ToolCall[];
  provider: string;
  latencyMs: number;
}

export interface ProviderConfig {
  name: string;
  url: string;
  key: string;
  model: string;
  perMinute: number;
  perDay: number;
}

/** One provider: its key, what we have spent, and whether it is resting. */
export class Provider {
  calls = 0;
  rateLimited = 0;
  failures = 0;
  readonly latencyMs = new Reservoir(200);
  /** When each call of the last 24 hours was made. */
  private spent: number[] = [];
  private restingUntil = 0;
  private failuresInARow = 0;

  constructor(readonly config: ProviderConfig) {}

  /** Staying under the limit ourselves beats finding out from a 429. */
  hasRoom(purpose: Purpose, now = Date.now()): boolean {
    if (now < this.restingUntil) return false;
    this.spent = this.spent.filter((at) => now - at < DAY);
    const lastMinute = this.spent.filter((at) => now - at < MINUTE).length;
    const share = purpose === 'commentary' ? COMMENTARY_SHARE : 1;
    const { perMinute, perDay } = this.config;
    return lastMinute < perMinute * share && this.spent.length < perDay * share;
  }

  async call(request: LlmRequest, timeoutMs: number): Promise<LlmReply | null> {
    const { name, url, key, model } = this.config;
    const startedAt = Date.now();
    this.spent.push(startedAt);
    this.calls += 1;
    try {
      const response = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: request.messages,
          tools: request.tools,
          temperature: request.temperature,
          reasoning_effort: 'low',
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Refused(response);
      const body = (await response.json()) as {
        choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
      };
      const message = body.choices?.[0]?.message;
      const latencyMs = Date.now() - startedAt;
      this.latencyMs.add(latencyMs);
      this.failuresInARow = 0;
      return {
        text: message?.content?.trim() ?? '',
        toolCalls: message?.tool_calls ?? [],
        provider: name,
        latencyMs,
      };
    } catch (err) {
      this.failures += 1;
      this.failuresInARow += 1;
      if (err instanceof Refused && err.status === 429) this.rateLimited += 1;
      const restMs = err instanceof Refused ? err.restMs : 0;
      // when it keeps failing or timing out, stop making people wait for it
      const tiredMs = this.failuresInARow >= 3 ? COOL_OFF_MS / 2 : 0;
      this.restingUntil = Date.now() + Math.max(restMs, tiredMs);
      throw err;
    }
  }
}

/** The provider answered, but not with a completion. Never carries the key or the prompt. */
class Refused extends Error {
  readonly status: number;
  readonly restMs: number;

  constructor(response: Response) {
    super(`answered ${response.status}`);
    this.status = response.status;
    const retryAfterS = Number(response.headers.get('retry-after'));
    if (response.status === 429) this.restMs = retryAfterS > 0 ? retryAfterS * 1000 : COOL_OFF_MS;
    else this.restMs = response.status === 401 || response.status === 403 ? BAD_KEY_MS : 5_000;
  }
}

/**
 * Asks whichever provider has room. It never throws: null means no model could answer in time, and
 * every caller has something sensible to do then.
 */
export class Llm {
  constructor(
    readonly providers: Provider[],
    private readonly log: FastifyBaseLogger,
  ) {}

  /** Groq is quicker, so it answers people. Gemini allows more calls, so it writes commentary. */
  private inOrder(purpose: Purpose): Provider[] {
    return purpose === 'commentary' ? this.providers.toReversed() : this.providers;
  }

  canTry(purpose: Purpose): boolean {
    return this.providers.some((provider) => provider.hasRoom(purpose));
  }

  async complete(request: LlmRequest): Promise<LlmReply | null> {
    const deadline = Date.now() + request.timeoutMs;
    for (const provider of this.inOrder(request.purpose)) {
      const left = deadline - Date.now();
      if (left < 200) break;
      if (!provider.hasRoom(request.purpose)) continue;
      try {
        return await provider.call(request, left);
      } catch (err) {
        const { purpose } = request;
        const why = err instanceof Error ? err.message : 'unknown';
        this.log.warn({ provider: provider.config.name, purpose, why }, 'llm_call_failed');
      }
    }
    return null;
  }
}

export function createLlm(env: Env, log: FastifyBaseLogger): Llm {
  const providers: Provider[] = [];
  if (env.GROQ_API_KEY) {
    providers.push(
      new Provider({
        name: 'groq',
        url: 'https://api.groq.com/openai/v1',
        key: env.GROQ_API_KEY,
        model: env.GROQ_MODEL,
        perMinute: env.GROQ_RPM,
        perDay: env.GROQ_RPD,
      }),
    );
  }
  if (env.GEMINI_API_KEY) {
    providers.push(
      new Provider({
        name: 'gemini',
        url: 'https://generativelanguage.googleapis.com/v1beta/openai',
        key: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        perMinute: env.GEMINI_RPM,
        perDay: env.GEMINI_RPD,
      }),
    );
  }
  return new Llm(providers, log);
}

/** Models like to wrap JSON in words or a code fence. This takes the JSON out, or null. */
export function jsonIn(text: string): unknown {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (start === -1 || end < start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}
