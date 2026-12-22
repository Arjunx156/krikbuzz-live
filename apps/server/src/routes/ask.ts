import { askBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import type { Asker } from '../ai/ask';
import type { Guards } from '../auth/guard';
import type { Hub } from '../realtime/hub';
import type { SimulatorManager } from '../sim/manager';

export function askRoutes(
  app: FastifyInstance,
  guards: Guards,
  sims: SimulatorManager,
  hub: Hub,
  asker: Asker,
): void {
  app.post<{ Params: { id: string } }>(
    '/api/matches/:id/ask',
    { onRequest: guards.requireAuth },
    async (request) => {
      const { id } = request.params;
      sims.get(id);
      const { question } = askBody.parse(request.body ?? {});
      return asker.answer(id, request.user!.id, question, hub.recentBalls(id));
    },
  );
}
