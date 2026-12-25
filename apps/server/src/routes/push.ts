import { subscribeBody, unsubscribeBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import type { WicketAlerts } from '../push/alerts';
import type { SimulatorManager } from '../sim/manager';

/** Wicket alerts belong to a browser, not to an account, so none of this needs a login. */
export function pushRoutes(app: FastifyInstance, sims: SimulatorManager, alerts: WicketAlerts) {
  const config = { rateLimit: { max: 10, timeWindow: '1 minute' } };

  /** The browser needs our public key to ask its push service for an address. */
  app.get('/api/push/key', () => ({ key: alerts.publicKey }));

  app.post('/api/push/subscribe', { config }, async (request, reply) => {
    const { matchId, subscription } = subscribeBody.parse(request.body ?? {});
    const untilInstance = await alerts.start(matchId, sims.get(matchId).lastBall, subscription);
    if (untilInstance === null) {
      throw new HttpError(422, 'push_failed', "Your browser's push service did not answer.");
    }
    return reply.code(201).send({ untilInstance });
  });

  app.delete('/api/push/subscribe', { config }, async (request) => {
    await alerts.stop(unsubscribeBody.parse(request.body ?? {}).endpoint);
    return { ok: true };
  });
}
