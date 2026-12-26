import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { LogController, type FastifyError, type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { createGuards } from './auth/guard';
import { Tokens } from './auth/jwt';
import type { Asker } from './ai/ask';
import type { Highlights } from './ai/highlights';
import type { Llm } from './ai/llm';
import type { Users } from './auth/users';
import type { Chat } from './chat/service';
import type { Store } from './db/queries';
import type { Env } from './env';
import { HttpError } from './errors';
import type { Metrics } from './metrics/metrics';
import { clientIp } from './net';
import type { Predictions } from './predictions/service';
import type { WicketAlerts } from './push/alerts';
import type { Hub } from './realtime/hub';
import type { Snapshots } from './realtime/snapshot';
import { authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';
import { askRoutes } from './routes/ask';
import { chatRoutes } from './routes/chat';
import { highlightRoutes } from './routes/highlights';
import { matchRoutes } from './routes/matches';
import { predictionRoutes } from './routes/predictions';
import { pushRoutes } from './routes/push';
import { simulateRoutes } from './routes/simulate';
import { statusRoutes } from './routes/status';
import type { SimulatorManager } from './sim/manager';
import { zipBigAnswers } from './zip';

const FOREIGN_KEY_VIOLATION = '23503';

export interface AppDeps {
  env: Env;
  store: Store;
  users: Users;
  hub: Hub;
  sims: SimulatorManager;
  metrics: Metrics;
  predictions: Predictions;
  chat: Chat;
  asker: Asker;
  highlights: Highlights;
  snapshots: Snapshots;
  alerts: WicketAlerts;
  llm: Llm;
}

export function createServer(env: Env): FastifyInstance {
  return Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: 'info' },
    bodyLimit: 16 * 1024,
    requestTimeout: 60_000, // or a body that never ends holds its connection for ever
    requestIdHeader: 'x-request-id',
    // the uptime pings would drown out everything else
    logController: new LogController({
      disableRequestLogging: (request) => request.url === '/api/health',
    }),
  });
}

export async function registerRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  const { env, store, users, hub, sims, metrics, predictions, chat, asker, highlights, llm } = deps;
  const { snapshots, alerts } = deps;

  app.decorateRequest('user', null);
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  useErrorShape(app);
  acceptEmptyJson(app);
  zipBigAnswers(app);

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: env.CORS_ORIGINS,
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 2 * 60 * 60, // the longest Chrome remembers, and one round trip less per request
  });
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (request) => clientIp(request.headers, request.ip),
  });

  const tokens = new Tokens(env.JWT_SECRET);
  const guards = createGuards(tokens, users);
  healthRoutes(app, store, sims);
  authRoutes(app, users, tokens, env.AUTH_ATTEMPTS_PER_MIN);
  matchRoutes(app, hub, sims, snapshots, highlights);
  simulateRoutes(app, guards, sims);
  predictionRoutes(app, guards, sims, predictions);
  chatRoutes(app, guards, sims, chat);
  askRoutes(app, guards, sims, hub, asker);
  highlightRoutes(app, sims, highlights);
  pushRoutes(app, sims, alerts);
  statusRoutes(app, hub, sims, metrics, llm);
}

/** Every error leaves as { error: "<code>", message: "<for humans>" }. */
function useErrorShape(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: 'not_found', message: 'Nothing lives at that address.' }),
  );

  app.setErrorHandler((err: FastifyError | HttpError | ZodError, request, reply) => {
    if (err instanceof HttpError) {
      const { retryAfterMs } = err.extra ?? {};
      if (typeof retryAfterMs === 'number') {
        reply.header('retry-after', Math.ceil(retryAfterMs / 1000));
      }
      return reply.code(err.status).send({ error: err.code, message: err.message, ...err.extra });
    }
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const field = issue?.path.join('.') ?? '';
      const message = `${field || 'body'}: ${issue?.message ?? 'is not valid'}`;
      return reply.code(400).send({ error: 'bad_request', field, message });
    }
    if (err.code === FOREIGN_KEY_VIOLATION) {
      // a token can outlive its account
      return reply
        .code(401)
        .send({ error: 'unauthorized', message: 'That account is gone. Sign up again.' });
    }
    const status = err.statusCode ?? 500;
    if (status === 429) {
      const message = 'Too many attempts. Wait a minute and try again.';
      return reply.code(429).send({ error: 'rate_limited', message });
    }
    if (status === 413) {
      // hanging up while the body is still coming makes Azure's proxy answer 502 in our place
      reply.removeHeader('connection');
    }
    if (status < 500) {
      return reply.code(status).send({ error: 'bad_request', message: err.message });
    }
    request.log.error({ err }, 'request_failed');
    return reply
      .code(500)
      .send({ error: 'internal', message: 'Something broke on our side. Try again.' });
  });
}

/** Fastify rejects an empty body sent as JSON. Treat it as {} and let the route decide. */
function acceptEmptyJson(app: FastifyInstance): void {
  const parseJson = app.getDefaultJsonParser('error', 'error');
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser<string>(
    'application/json',
    { parseAs: 'string' },
    (request, body, done) => {
      if (body === '') done(null, {});
      else void parseJson(request, body, done);
    },
  );
}
