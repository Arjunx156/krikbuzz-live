import { seqParam } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import type { Hub } from '../realtime/hub';
import type { SimulatorManager } from '../sim/manager';

const MAX_BALLS = 1000;

export function matchRoutes(app: FastifyInstance, hub: Hub, sims: SimulatorManager): void {
  app.get('/api/matches', (_request, reply) =>
    reply.header('cache-control', 'no-store').send({ matches: sims.summaries() }),
  );

  app.get<{ Params: { id: string }; Querystring: { since?: string } }>(
    '/api/matches/:id/balls',
    async (request, reply) => {
      const { id } = request.params;
      sims.get(id);
      const since = seqParam.default(0).safeParse(request.query.since);
      if (!since.success) {
        throw new HttpError(400, 'bad_since', 'since must be a whole number, 0 or more.');
      }
      // one extra tells us whether there is another page
      const entries = await hub.history(id, since.data, MAX_BALLS + 1);
      const page = entries.slice(0, MAX_BALLS).map((entry) => entry.ball);
      const more = entries.length > MAX_BALLS ? { nextSince: page.at(-1)!.seq } : {};
      return reply.header('cache-control', 'no-store').send({ balls: page, ...more });
    },
  );
}
