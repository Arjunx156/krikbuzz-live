import type { ChatMessage } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Moderator } from '../ai/moderation';
import type { Identity } from '../auth/jwt';
import type { FanStore, ModerationEntry } from '../db/fans';
import { HttpError } from '../errors';
import type { Metrics } from '../metrics/metrics';
import type { Hub } from '../realtime/hub';
import { SlidingWindow } from './rateLimit';
import { hasLink, isAbusive } from './wordFilter';

const MESSAGES = 5;
const WINDOW_MS = 10_000;
const HISTORY = 30;

type Verdict = Pick<ModerationEntry, 'verdict' | 'layer' | 'reason'>;

const WHY: Record<string, string> = {
  links: "Not sent: links aren't allowed in chat.",
  spam: 'Not sent: that looks like spam.',
};
const ABUSIVE = "Not sent: abusive language isn't allowed here.";

/** A message is checked first and only then stored and shown, so nobody ever sees a blocked one. */
export class Chat {
  private readonly pace = new SlidingWindow(MESSAGES, WINDOW_MS);

  constructor(
    private readonly store: FanStore,
    private readonly hub: Hub,
    private readonly moderator: Moderator,
    private readonly metrics: Metrics,
    private readonly log: FastifyBaseLogger,
  ) {}

  async post(matchId: string, user: Identity, text: string): Promise<ChatMessage> {
    // blocked messages count too, so nobody can hammer the filter to find a way round it
    const waitMs = this.pace.take(`${matchId}:${user.id}`);
    if (waitMs > 0) {
      this.metrics.chat.rateLimited += 1;
      const seconds = Math.ceil(waitMs / 1000);
      throw new HttpError(429, 'rate_limited', `Slow down. You can send again in ${seconds} s.`, {
        retryAfterMs: waitMs,
      });
    }

    const startedAt = performance.now();
    const { verdict, layer, reason } = await this.judge(user, text);
    const latencyMs = Math.round(performance.now() - startedAt);
    // a record for us, so it must neither slow the message down nor stop it
    this.store
      .logModeration({ userId: user.id, matchId, text, verdict, layer, reason, latencyMs })
      .catch((err: unknown) => this.log.warn({ err }, 'moderation_log_failed'));
    this.metrics.moderation[verdict === 'block' ? 'blocked' : 'allowed'] += 1;
    if (layer === 'failsafe') this.metrics.moderation.failsafe += 1;
    if (verdict === 'block') {
      throw new HttpError(422, 'blocked', WHY[reason ?? ''] ?? ABUSIVE, { reason, layer });
    }

    const message = await this.store.addMessage(matchId, user.id, text);
    this.hub.broadcast(matchId, { type: 'chat', ...message });
    this.metrics.chat.messages += 1;
    return message;
  }

  history(matchId: string): Promise<ChatMessage[]> {
    return this.store.recentMessages(matchId, HISTORY);
  }

  /** Our own word list first, then the AI. */
  private async judge(user: Identity, text: string): Promise<Verdict> {
    if (isAbusive(text)) {
      return { verdict: 'block', layer: 'local', reason: 'abusive_language' };
    }
    if (hasLink(text) && user.role !== 'admin') {
      return { verdict: 'block', layer: 'local', reason: 'links' };
    }
    const opinion = await this.moderator.check(text);
    // no AI right now. The word list has already passed this message, so let it through.
    if (!opinion) return { verdict: 'allow', layer: 'failsafe', reason: 'ai_unavailable' };
    return opinion.allow
      ? { verdict: 'allow', layer: 'llm', reason: null }
      : { verdict: 'block', layer: 'llm', reason: opinion.category };
  }
}
