import { predictionBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import type { Guards } from '../auth/guard';
import type { Predictions } from '../predictions/service';
import type { SimulatorManager } from '../sim/manager';

type Params = { Params: { id: string } };

export function predictionRoutes(
  app: FastifyInstance,
  guards: Guards,
  sims: SimulatorManager,
  predictions: Predictions,
): void {
  app.post<Params>(
    '/api/matches/:id/predictions',
    { onRequest: guards.requireAuth },
    async (request, reply) => {
      const { id } = request.params;
      const match = sims.get(id);
      const call = predictionBody.parse(request.body ?? {});
      const prediction = await predictions.add(id, request.user!.id, call, match.openWindow());
      return reply.code(201).send({ prediction });
    },
  );

  /** The fan's own calls, so they are still there after a reload. */
  app.get<Params>(
    '/api/matches/:id/predictions',
    { onRequest: guards.requireAuth },
    async (request) => {
      const { id } = request.params;
      sims.get(id);
      return { predictions: await predictions.mine(id, request.user!.id) };
    },
  );

  app.get<Params>('/api/matches/:id/leaderboard', (request, reply) => {
    const { id } = request.params;
    sims.get(id);
    const { rows, instance } = predictions.leaderboard(id);
    return reply.header('cache-control', 'no-store').send({ leaderboard: rows, instance });
  });
}
