import type { FastifyInstance } from 'fastify';
import type { Highlights } from '../ai/highlights';
import type { SimulatorManager } from '../sim/manager';

/** Innings that finished before a fan arrived. Later ones come over the socket. */
export function highlightRoutes(
  app: FastifyInstance,
  sims: SimulatorManager,
  highlights: Highlights,
): void {
  app.get<{ Params: { id: string } }>('/api/matches/:id/highlights', (request, reply) => {
    const { id } = request.params;
    sims.get(id);
    return reply.header('cache-control', 'no-store').send({ innings: highlights.of(id) });
  });
}
