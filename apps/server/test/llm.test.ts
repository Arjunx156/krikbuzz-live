import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createLlm,
  jsonIn,
  Llm,
  Pot,
  Provider,
  type LlmRequest,
  type ProviderConfig,
} from '../src/ai/llm';
import { loadEnv } from '../src/env';

interface Canned {
  status?: number;
  headers?: Record<string, string>;
  text?: string;
  delayMs?: number;
}

/** A small HTTP server that answers like Groq and Gemini do. */
class FakeProvider {
  readonly bodies: { model: string; reasoning_effort: string }[] = [];
  readonly keys: (string | undefined)[] = [];
  next: Canned[] = [];
  private readonly http: Server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      this.bodies.push(JSON.parse(body) as { model: string; reasoning_effort: string });
      this.keys.push(request.headers.authorization);
      const { status = 200, headers = {}, text = 'hi', delayMs = 0 } = this.next.shift() ?? {};
      setTimeout(() => {
        response.writeHead(status, { 'content-type': 'application/json', ...headers });
        response.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
      }, delayMs);
    });
  });

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.http.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.http.address() as AddressInfo).port}`;
  }

  stop(): void {
    this.http.closeAllConnections();
    this.http.close();
  }
}

const request = (purpose: LlmRequest['purpose'], timeoutMs = 1_000): LlmRequest => ({
  purpose,
  messages: [{ role: 'user', content: 'hello' }],
  temperature: 0,
  timeoutMs,
});

let groq: FakeProvider;
let gemini: FakeProvider;
let make: (limits?: Partial<ProviderConfig>) => Llm;

beforeEach(async () => {
  groq = new FakeProvider();
  gemini = new FakeProvider();
  const urls = { groq: await groq.start(), gemini: await gemini.start() };
  make = (limits = {}) => {
    const provider = (name: 'groq' | 'gemini') =>
      new Provider({
        name,
        url: urls[name],
        key: `${name}-key`,
        model: `${name}-model`,
        perMinute: 10,
        perDay: 100,
        thinking: 'low',
        ...limits,
      });
    return new Llm([provider('groq'), provider('gemini')], Fastify({ logger: false }).log);
  };
});
afterEach(() => {
  groq.stop();
  gemini.stop();
});

describe('choosing a provider', () => {
  it('sends people to Groq and commentary to Gemini', async () => {
    const llm = make();
    expect((await llm.complete(request('ask')))!.provider).toBe('groq');
    expect((await llm.complete(request('commentary')))!.provider).toBe('gemini');
    expect(groq.keys).toEqual(['Bearer groq-key']);
    expect(gemini.bodies[0]!.model).toBe('gemini-model');
  });

  it('moves on to the other one when the first says it is busy', async () => {
    const llm = make();
    groq.next = [{ status: 429, headers: { 'retry-after': '30' } }];
    expect((await llm.complete(request('ask')))!.provider).toBe('gemini');
    // and leaves Groq alone for as long as it asked
    await llm.complete(request('ask'));
    expect(groq.bodies).toHaveLength(1);
    const [first] = llm.providers;
    expect([first!.rateLimited, first!.lastProblem]).toEqual([1, 'answered 429']);
    expect(first!.hasRoom('ask', Date.now() + 29_000)).toBe(false);
    expect(first!.hasRoom('ask', Date.now() + 31_000)).toBe(true);
  });

  it('counts the calls of each Groq model by itself', () => {
    const env = loadEnv({
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: 'x'.repeat(32),
      GROQ_API_KEY: 'k',
      GROQ_MODEL: 'big, small',
      GEMINI_API_KEY: 'k',
      GEMINI_MODEL: 'other',
    });
    const { providers } = createLlm(env, Fastify({ logger: false }).log);
    expect(providers.map(({ config }) => config.model)).toEqual(['big', 'small', 'other']);
    expect(providers.map((provider) => provider.leftToday())).toEqual([100, 100, 500]);
  });

  it('has Qwen answer without thinking first, which would end up in the answer', async () => {
    const env = loadEnv({
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: 'x'.repeat(32),
      GROQ_API_KEY: 'k',
      GROQ_MODEL: 'openai/gpt-oss-20b,qwen/qwen3.8-27b',
    });
    const configs = createLlm(env, Fastify({ logger: false }).log).providers.map((p) => p.config);
    expect(configs.map(({ thinking }) => thinking)).toEqual(['low', 'none']);
    await make({ thinking: 'none' }).complete(request('ask'));
    expect(groq.bodies[0]!.reasoning_effort).toBe('none');
  });

  it('leaves a model that does not exist any more alone', async () => {
    const [provider] = make().providers;
    groq.next = [{ status: 404 }];
    await provider!.call(request('ask'), 500).catch(() => {});
    expect(provider!.hasRoom('ask', Date.now() + 9 * 60_000)).toBe(false);
  });

  it('stops trusting a provider that keeps failing', async () => {
    const [provider] = make().providers;
    groq.next = Array.from({ length: 3 }, () => ({ status: 500 }));
    for (let i = 0; i < 3; i++) await provider!.call(request('ask'), 500).catch(() => {});
    expect(provider!.hasRoom('ask', Date.now() + 20_000)).toBe(false);
    expect(provider!.hasRoom('ask', Date.now() + 31_000)).toBe(true);
  });
});

describe('when nobody can answer', () => {
  it('returns null instead of throwing', async () => {
    groq.next = [{ status: 500 }];
    gemini.next = [{ status: 401 }];
    expect(await make().complete(request('ask'))).toBeNull();
  });

  it('gives up on time, however slow the provider is', async () => {
    groq.next = [{ delayMs: 2_000 }];
    const startedAt = Date.now();
    expect(await make().complete(request('moderation', 300))).toBeNull();
    expect(Date.now() - startedAt).toBeLessThan(900);
  });
});

describe('budgets', () => {
  it('stops itself before the provider would', async () => {
    const llm = make({ perMinute: 2 });
    for (let i = 0; i < 4; i++) expect(await llm.complete(request('ask'))).not.toBeNull();
    expect(await llm.complete(request('ask'))).toBeNull();
    expect([groq.bodies.length, gemini.bodies.length]).toEqual([2, 2]);
  });

  it('keeps some calls back from commentary, for people, and most of the quick ones', async () => {
    const llm = make({ perMinute: 10 });
    for (let i = 0; i < 14; i++) await llm.complete(request('commentary'));
    expect([groq.bodies.length, gemini.bodies.length]).toEqual([3, 7]);
    expect(llm.canComment(true)).toBe(false);
    expect(await llm.complete(request('ask'))).not.toBeNull();
  });

  it('believes a provider that says how many calls are left', async () => {
    const [provider] = make().providers;
    const said = (left: string) => ({
      headers: { 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-remaining-requests': left },
    });
    groq.next = [said('640'), said('200'), said('0')];
    await provider!.call(request('ask'), 500);
    expect([provider!.perDay, provider!.leftToday()]).toEqual([1000, 640]);
    await provider!.call(request('ask'), 500);
    // under the 70% that is kept for people
    expect([provider!.hasRoom('commentary'), provider!.hasRoom('ask')]).toEqual([false, true]);
    await provider!.call(request('ask'), 500);
    expect(provider!.hasRoom('ask')).toBe(false);
    // what it said an hour ago says nothing about now
    expect(provider!.hasRoom('ask', Date.now() + 61 * 60_000)).toBe(true);
  });

  it('gives a slow first provider only part of the time', async () => {
    groq.next = [{ delayMs: 2_000 }];
    expect((await make().complete(request('ask', 2_000)))!.provider).toBe('gemini');
    expect(groq.bodies).toHaveLength(1);
  });

  it('asks the first provider however uneven the time left is', async () => {
    const llm = make();
    // part of these is a fraction of a millisecond, which a timer refuses
    for (const timeoutMs of [2_501, 2_502, 2_503]) {
      expect((await llm.complete(request('ask', timeoutMs)))!.provider).toBe('groq');
    }
  });

  it('gets the calls back as the minute and the day pass', async () => {
    const [provider] = make({ perMinute: 1, perDay: 2 }).providers;
    await provider!.call(request('ask'), 500);
    expect(provider!.hasRoom('ask')).toBe(false);
    expect(provider!.hasRoom('ask', Date.now() + 61_000)).toBe(true);
    await provider!.call(request('ask'), 500);
    expect(provider!.hasRoom('ask', Date.now() + 61_000)).toBe(false);
    expect(provider!.hasRoom('ask', Date.now() + 25 * 60 * 60_000)).toBe(true);
  });
});

describe('the pot of calls for commentary', () => {
  const HOUR = 60 * 60_000;

  it('empties when it is used and fills up again through the day', () => {
    const pot = new Pot();
    const start = Date.now();
    expect(pot.level(240, start)).toBe(1);
    for (let i = 0; i < 72; i += 1) pot.take(); // 30% of the day's calls
    expect(pot.level(240, start)).toBeLessThan(0.01);
    expect(pot.level(240, start + 3.6 * HOUR)).toBeCloseTo(0.5, 1);
    expect(pot.level(240, start + 24 * HOUR)).toBe(1);
  });

  it('is kept for big moments once it runs low', async () => {
    const llm = make({ perMinute: 1000, perDay: 100 }); // the pot holds 30
    expect(llm.canComment(false)).toBe(true);
    await Promise.all(Array.from({ length: 20 }, () => llm.complete(request('commentary'))));
    expect([llm.canComment(false), llm.canComment(true)]).toEqual([false, true]);
  });
});

describe('jsonIn', () => {
  it.each([
    ['{"allow": true}', { allow: true }],
    ['```json\n[{"id": 1}]\n```', [{ id: 1 }]],
    ['Sure, here it is: {"a": [1, 2]} Hope that helps', { a: [1, 2] }],
    ['no json here', null],
    ['{"cut": "off', null],
  ])('reads %j', (text, expected) => {
    expect(jsonIn(text)).toEqual(expected);
  });
});
