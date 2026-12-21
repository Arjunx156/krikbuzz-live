import { matchId, simulateBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import type { Guards } from '../auth/guard';
import type { SimulatorManager } from '../sim/manager';

export function simulateRoutes(app: FastifyInstance, guards: Guards, sims: SimulatorManager): void {
  app.post<{ Params: { id: string } }>(
    '/api/matches/:id/simulate',
    { onRequest: guards.requireAdmin },
    async (request) => {
      const id = matchId.parse(request.params.id);
      const body = (request.body ?? {}) as { action?: unknown };
      // no action means "make sure it is running", the harmless reading of an empty request
      const action = simulateBody.parse(body.action === undefined ? { action: 'resume' } : body);
      return { ok: true, state: await sims.control(id, action) };
    },
  );
}
