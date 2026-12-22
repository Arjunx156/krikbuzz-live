import { chatBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import type { Guards } from '../auth/guard';
import type { Chat } from '../chat/service';
import type { SimulatorManager } from '../sim/manager';

type Params = { Params: { id: string } };

export function chatRoutes(
  app: FastifyInstance,
  guards: Guards,
  sims: SimulatorManager,
  chat: Chat,
): void {
  app.post<Params>(
    '/api/matches/:id/chat',
    { onRequest: guards.requireAuth },
    async (request, reply) => {
      const { id } = request.params;
      sims.get(id);
      const { text } = chatBody.parse(request.body ?? {});
      return reply.code(201).send({ message: await chat.post(id, request.user!, text) });
    },
  );

  /** The latest messages, for people who have just arrived or come back. */
  app.get<Params>('/api/matches/:id/chat', async (request, reply) => {
    const { id } = request.params;
    sims.get(id);
    return reply.header('cache-control', 'no-store').send({ messages: await chat.history(id) });
  });
}
