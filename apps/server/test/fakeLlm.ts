import type { Llm, LlmReply, LlmRequest } from '../src/ai/llm';

type Answer = string | { calls: { name: string; args: unknown }[] } | null;

/** A model that says what the test tells it to, and remembers what it was asked. */
export class FakeLlm {
  readonly asked: LlmRequest[] = [];
  private readonly answers: Answer[] = [];
  hasRoom = true;

  willSay(...answers: Answer[]): void {
    this.answers.push(...answers);
  }

  canComment(): boolean {
    return this.hasRoom;
  }

  complete(request: LlmRequest): Promise<LlmReply | null> {
    this.asked.push(request);
    const answer = this.answers.shift() ?? null;
    if (answer === null) return Promise.resolve(null);
    const reply = { text: '', toolCalls: [], provider: 'fake', latencyMs: 5 };
    if (typeof answer === 'string') return Promise.resolve({ ...reply, text: answer });
    const toolCalls = answer.calls.map(({ name, args }, i) => ({
      id: String(i),
      type: 'function' as const,
      function: { name, arguments: JSON.stringify(args) },
    }));
    return Promise.resolve({ ...reply, toolCalls });
  }

  /** The class has private fields, so the fake cannot be one by shape alone. */
  get asLlm(): Llm {
    return this as unknown as Llm;
  }
}
