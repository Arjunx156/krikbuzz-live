import { seqParam } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import type { Highlights } from '../ai/highlights';
import type { Hub } from '../realtime/hub';
import type { Snapshots } from '../realtime/snapshot';
import type { SimulatorManager } from '../sim/manager';

const MAX_BALLS = 1000;

export function matchRoutes(
  app: FastifyInstance,
  hub: Hub,
  sims: SimulatorManager,
  snapshots: Snapshots,
  highlights: Highlights,
): void {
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
      const page = entries.slice(0, MAX_BALLS);
      const more = entries.length > MAX_BALLS ? `,"nextSince":${page.at(-1)!.seq}` : '';
      // the balls are JSON already: the very text that went out over the socket
      return reply
        .header('cache-control', 'no-store')
        .type('application/json')
        .send(`{"balls":[${page.map((entry) => entry.frame).join()}]${more}}`);
    },
  );

  /** All a page needs to draw the match, in one go. The socket carries on from its last ball. */
  app.get<{ Params: { id: string } }>('/api/matches/:id/snapshot', async (request, reply) => {
    const { id } = request.params;
    const { json, zipped } = snapshots.of(sims.get(id).summary(), highlights.of(id));
    reply
      .header('cache-control', 'no-store')
      .header('vary', 'Origin, Accept-Encoding')
      .type('application/json');
    const canUnzip = /\bgzip\b/.test(String(request.headers['accept-encoding']));
    return canUnzip
      ? reply.header('content-encoding', 'gzip').send(await zipped)
      : reply.send(json);
  });
}
