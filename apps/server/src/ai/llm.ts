import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../env';
import { Reservoir } from '../metrics/metrics';

// Groq and Gemini both speak the OpenAI chat format, so one small adapter covers them.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/**
 * How much of its allowance a provider may give to commentary. The rest is kept for people: we have
 * phrases of our own for a ball, but none for a question. Groq is the quick one, so it keeps more.
 */
const COMMENTARY_SHARE = { groq: 0.3, gemini: 0.7 };
/** The part of a day's commentary that can be used in one go. See `Pot`. */
const POT = 0.3;
/** Below this only the big moments are sent to a model. */
const RUNNING_LOW = 0.4;
/** The first provider gets this much of the time, if that leaves enough for a second one. */
const FIRST_GO = 0.6;
const ENOUGH_FOR_TWO_MS = 2_000;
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
  name: keyof typeof COMMENTARY_SHARE;
  url: string;
  key: string;
  model: string;
  perMinute: number;
  perDay: number;
  /** How long the model may think before it answers. */
  thinking: 'none' | 'low';
}

/**
 * Calls for commentary, topped up a little all day long. Without it a busy morning would use up the
 * day's free calls, and whoever opened the page in the evening would find no AI at all.
 */
export class Pot {
  private spent = 0;
  private at = Date.now();

  /** How full it is, from 0 to 1. `perDay` is what the pot gets in 24 hours. */
  level(perDay: number, now = Date.now()): number {
    this.spent = Math.max(0, this.spent - ((now - this.at) / DAY) * perDay);
    this.at = now;
    return Math.max(0, 1 - this.spent / (perDay * POT));
  }

  take(): void {
    this.spent += 1;
  }
}

/** One provider: its key, what we have spent, and whether it is resting. */
export class Provider {
  calls = 0;
  rateLimited = 0;
  failures = 0;
  /** Why the last call that failed did, for the status page. */
  lastProblem: string | null = null;
  readonly latencyMs = new Reservoir(200);
  /** When each call of the last 24 hours was made. */
  private spent: number[] = [];
  private restingUntil = 0;
  private failuresInARow = 0;
  /** What the provider itself last said. Ours starts from nothing whenever the server restarts. */
  private told: { perDay: number; left: number; at: number } | null = null;

  constructor(readonly config: ProviderConfig) {}

  get perDay(): number {
    return this.told?.perDay ?? this.config.perDay;
  }

  /** Calls left today, going by our own count and by theirs, whichever is less. */
  leftToday(now = Date.now()): number {
    this.spent = this.spent.filter((at) => now - at < DAY);
    const ours = this.perDay - this.spent.length;
    const isFresh = this.told !== null && now - this.told.at < 60 * MINUTE;
    return Math.max(0, isFresh ? Math.min(ours, this.told!.left) : ours);
  }

  /** Staying under the limit ourselves beats finding out from a 429. */
  hasRoom(purpose: Purpose, now = Date.now()): boolean {
    if (now < this.restingUntil) return false;
    const lastMinute = this.spent.filter((at) => now - at < MINUTE).length;
    const share = purpose === 'commentary' ? COMMENTARY_SHARE[this.config.name] : 1;
    return (
      lastMinute < this.config.perMinute * share && this.leftToday(now) > this.perDay * (1 - share)
    );
  }

  async call(request: LlmRequest, timeoutMs: number): Promise<LlmReply | null> {
    const { name, url, key, model, thinking } = this.config;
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
          reasoning_effort: thinking,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      this.listen(response.headers);
      if (!response.ok) throw new Refused(response, await codeIn(response));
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
      this.lastProblem = err instanceof Error ? err.message : 'unknown';
      if (err instanceof Refused && err.status === 429) this.rateLimited += 1;
      const restMs = err instanceof Refused ? err.restMs : 0;
      // when it keeps failing or timing out, stop making people wait for it
      const tiredMs = this.failuresInARow >= 3 ? COOL_OFF_MS / 2 : 0;
      this.restingUntil = Date.now() + Math.max(restMs, tiredMs);
      throw err;
    }
  }

  /** Groq says with every answer how many calls a day the key is good for and how many are left. */
  private listen(headers: Headers): void {
    const perDay = Number(headers.get('x-ratelimit-limit-requests'));
    const left = Number(headers.get('x-ratelimit-remaining-requests'));
    if (perDay > 0) this.told = { perDay, left, at: Date.now() };
  }
}

/** The provider answered, but not with a completion. Never carries the key or the prompt. */
class Refused extends Error {
  readonly status: number;
  readonly restMs: number;

  constructor(response: Response, code: string) {
    super(`answered ${response.status} ${code}`.trim());
    this.status = response.status;
    const retryAfterS = Number(response.headers.get('retry-after'));
    if (response.status === 429) this.restMs = retryAfterS > 0 ? retryAfterS * 1000 : COOL_OFF_MS;
    // a bad key or a model that is gone will not be better in a few seconds
    else this.restMs = [401, 403, 404].includes(response.status) ? BAD_KEY_MS : 5_000;
  }
}

/** The short code in an error, such as "model_not_found". The rest can quote the prompt. */
async function codeIn(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null;
  const code = body?.error?.code;
  return typeof code === 'string' ? code : '';
}

/**
 * Asks whichever provider has room. It never throws: null means no model could answer in time, and
 * every caller has something sensible to do then.
 */
export class Llm {
  private readonly pot = new Pot();

  constructor(
    readonly providers: Provider[],
    private readonly log: FastifyBaseLogger,
  ) {}

  /**
   * Groq is quicker, so it answers people, with its bigger model first. Gemini allows more calls,
   * so it writes commentary.
   */
  private inOrder(purpose: Purpose): Provider[] {
    return purpose === 'commentary' ? this.providers.toReversed() : this.providers;
  }

  /** How much of the commentary allowance is there right now, from 0 to 1. */
  commentaryLeft(): number {
    const perDay = this.providers.reduce(
      (sum, provider) => sum + provider.perDay * COMMENTARY_SHARE[provider.config.name],
      0,
    );
    return perDay === 0 ? 0 : this.pot.level(perDay);
  }

  /** Ordinary balls get a model's line while there is plenty, big moments as long as there is any. */
  canComment(isBig: boolean): boolean {
    return (
      this.commentaryLeft() > (isBig ? 0 : RUNNING_LOW) &&
      this.providers.some((provider) => provider.hasRoom('commentary'))
    );
  }

  async complete(request: LlmRequest): Promise<LlmReply | null> {
    const deadline = Date.now() + request.timeoutMs;
    if (request.purpose === 'commentary') this.pot.take();
    const able = this.inOrder(request.purpose).filter((p) => p.hasRoom(request.purpose));
    for (const [i, provider] of able.entries()) {
      const left = deadline - Date.now();
      if (left < 200) break;
      const hasBackup = i < able.length - 1 && left >= ENOUGH_FOR_TWO_MS;
      try {
        return await provider.call(request, hasBackup ? Math.round(left * FIRST_GO) : left);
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
  // Groq counts every model by itself, so each one brings free calls of its own
  for (const model of env.GROQ_API_KEY ? env.GROQ_MODEL : []) {
    providers.push(
      new Provider({
        name: 'groq',
        url: 'https://api.groq.com/openai/v1',
        key: env.GROQ_API_KEY!,
        model,
        perMinute: env.GROQ_RPM,
        perDay: env.GROQ_RPD,
        // Qwen writes its thoughts into the answer, and is quick and good enough without them
        thinking: model.startsWith('qwen') ? 'none' : 'low',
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
        thinking: 'low',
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
