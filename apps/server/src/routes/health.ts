import type { FastifyInstance } from 'fastify';
import type { Store } from '../db/queries';
import { DEMO, type SimulatorManager } from '../sim/manager';

const STALE_BALL_MS = 10_000;

export function healthRoutes(app: FastifyInstance, store: Store, sims: SimulatorManager): void {
  // no database call, so uptime pings stay instant
  app.get('/api/health', () => ({ status: 'ok' }));

  app.get('/api/health/deep', async (_request, reply) => {
    const db = await store.ping().then(
      () => 'ok',
      () => 'down',
    );
    const { lastBallAgoMs, paused } = sims.get(DEMO).status();
    const bowling = paused || (lastBallAgoMs !== null && lastBallAgoMs < STALE_BALL_MS);
    const healthy = db === 'ok' && bowling;
    return reply
      .code(healthy ? 200 : 503)
      .send({ status: healthy ? 'ok' : 'degraded', db, sim: { lastBallAgoMs, paused } });
  });
}
