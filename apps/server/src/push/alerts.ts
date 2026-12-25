import { describeResult, howOutInWords, inningsIsOver, plural, type Ball } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import { sendNotification } from 'web-push';
import { total } from '../ai/answers';
import { surname } from '../ai/ballFacts';
import { teamName, viewOf } from '../ai/view';
import type { Subscription, Subscriptions } from '../db/subscriptions';
import type { Metrics } from '../metrics/metrics';
import type { Hub } from '../realtime/hub';
import type { Keys } from './keys';

const AT_ONCE = 4;
const TIMEOUT_MS = 5_000;
/** An old wicket is no news, so a phone that is off for longer than this never hears about it. */
const KEEP_FOR_S = 60;
/** What a push service says about a browser that has gone or has said no. */
const GONE = [403, 404, 410];

/** What the service worker shows. Two with the same tag replace each other. */
export interface Notice {
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** Signs a notice as ours. A push service asks for an address to write to if we misbehave. */
export const optionsFor = (keys: Keys) => ({
  vapidDetails: { subject: 'https://github.com/Arjunx156/krikbuzz-live', ...keys },
  TTL: KEEP_FOR_S,
  urgency: 'high' as const,
  timeout: TIMEOUT_MS,
});

/** Tells fans who are not looking that a wicket has fallen, even with the page closed. */
export class WicketAlerts {
  constructor(
    private readonly keys: Keys,
    private readonly store: Subscriptions,
    private readonly hub: Hub,
    private readonly metrics: Metrics,
    private readonly log: FastifyBaseLogger,
  ) {}

  get publicKey(): string {
    return this.keys.publicKey;
  }

  /**
   * Alerts are for one match, because here the next one starts at once and it would never stop.
   * Somebody who asks in a second innings gets the next match too. Says which match is the last,
   * or null when the push service did not take the first notice, because then they are not on.
   */
  async start(matchId: string, last: Ball | undefined, to: Subscription): Promise<number | null> {
    const [instance, innings] = [last?.instance ?? 1, last?.innings ?? 1];
    const untilInstance = innings === 1 ? instance : instance + 1;
    await this.store.save(matchId, untilInstance, to);
    const until = innings === 1 ? 'this match ends' : 'the next match ends';
    const isOn = await this.sendOne(to, {
      title: 'Wicket alerts are on',
      body: `You will hear about the wickets until ${until}.`,
      tag: matchId,
      url: `/match/${matchId}`,
    });
    if (isOn) return untilInstance;
    await this.store.remove(to.endpoint);
    return null;
  }

  stop(endpoint: string): Promise<void> {
    return this.store.remove(endpoint);
  }

  async afterBall(ball: Ball): Promise<void> {
    const { matchId, instance, innings, score, wicket } = ball;
    if (innings === 2 && inningsIsOver(score)) {
      await this.send(await this.store.takeFinished(matchId, instance), resultNotice(ball));
    } else if (wicket) {
      const to = await this.store.due(matchId, instance);
      if (to.length > 0) await this.send(to, wicketNotice(ball, this.hub.recentBalls(matchId)));
    }
  }

  /** A few at a time, so a thousand phones cannot take the whole server away from the match. */
  private async send(to: Subscription[], notice: Notice): Promise<void> {
    const waiting = [...to];
    const worker = async () => {
      for (let next = waiting.pop(); next; next = waiting.pop()) await this.sendOne(next, notice);
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  }

  private async sendOne(to: Subscription, notice: Notice): Promise<boolean> {
    try {
      await sendNotification(to, JSON.stringify(notice), optionsFor(this.keys));
      this.metrics.push.sent += 1;
      return true;
    } catch (err) {
      this.metrics.push.failed += 1;
      const status = (err as { statusCode?: number }).statusCode;
      if (GONE.includes(status ?? 0)) await this.store.remove(to.endpoint);
      else this.log.warn({ status, why: (err as Error).message }, 'push_failed');
      return false;
    }
  }
}

function wicketNotice(ball: Ball, recent: Ball[]): Notice {
  const { wicket, bowler, score, battingTeam, matchId } = ball;
  const { playerOut } = wicket!;
  // later balls may be in already, and they must not change what this one says
  const card = viewOf(recent.filter((other) => other.seq <= ball.seq))!.cards.at(-1)!;
  const line = card.batting.find((batter) => batter.name === playerOut)!;
  const need =
    score.target === null
      ? ''
      : ` They need ${plural(score.target - score.runs, 'run')} from ${plural(score.ballsLeft, 'ball')}.`;
  const how = howOutInWords(wicket!, bowler);
  return {
    title: `${surname(playerOut)} is out for ${line.runs}`,
    body: `${how[0]!.toUpperCase()}${how.slice(1)}. ${teamName(battingTeam)} are ${total(score)} after ${Number(score.overs)} overs.${need}`,
    tag: matchId,
    url: `/match/${matchId}`,
  };
}

function resultNotice({ score, battingTeam, bowlingTeam, matchId }: Ball): Notice {
  return {
    title: describeResult(score, teamName(battingTeam), teamName(bowlingTeam)),
    body: 'That was your match, so the alerts stop here. Turn them on again for the next one.',
    tag: matchId,
    url: `/match/${matchId}`,
  };
}
