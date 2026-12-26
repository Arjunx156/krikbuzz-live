import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/** Below this it all fits in one network packet anyway. */
const WORTH_IT = 1024;

export const zip = promisify(gzip);

export const canUnzip = (request: FastifyRequest): boolean =>
  /\bgzip\b/.test(String(request.headers['accept-encoding']));

/**
 * Big answers go out zipped, a tenth of the size. Render's proxy does this for us and Azure's does
 * not, so we do it ourselves. Node zips on another thread, so the match does not wait for it.
 */
export function zipBigAnswers(app: FastifyInstance): void {
  app.addHook('onSend', async (request, reply, payload) => {
    if (typeof payload !== 'string' || payload.length < WORTH_IT) return payload;
    reply.header('vary', 'Origin, Accept-Encoding');
    if (!canUnzip(request)) return payload;
    reply.header('content-encoding', 'gzip');
    return zip(payload);
  });
}
