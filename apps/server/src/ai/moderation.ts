import { z } from 'zod';
import { jsonIn, type Llm } from './llm';
import { MODERATION } from './prompts';

const TIMEOUT_MS = 1_200;

const verdict = z.object({
  allow: z.boolean(),
  category: z.enum(['ok', 'hate', 'sexual', 'threat', 'harassment', 'spam', 'other']),
});
type Opinion = z.infer<typeof verdict>;

/** The second moderation layer: meaning, not just words. */
export class Moderator {
  constructor(private readonly llm: Llm) {}

  /** Null when no model answered in time or the answer made no sense. */
  async check(text: string): Promise<Opinion | null> {
    const reply = await this.llm.complete({
      purpose: 'moderation',
      temperature: 0,
      timeoutMs: TIMEOUT_MS,
      messages: [
        { role: 'system', content: MODERATION },
        // JSON.stringify, so a message cannot close the quotes and speak as us
        { role: 'user', content: `MESSAGE: ${JSON.stringify(text)}` },
      ],
    });
    if (!reply) return null;
    const parsed = verdict.safeParse(jsonIn(reply.text));
    return parsed.success ? parsed.data : null;
  }
}
