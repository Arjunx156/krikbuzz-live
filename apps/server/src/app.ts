import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { LogController, type FastifyError, type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { createGuards } from './auth/guard';
import { Tokens } from './auth/jwt';
import type { Users } from './auth/users';
import type { Store } from './db/queries';
import type { Env } from './env';
import { HttpError } from './errors';
import type { Metrics } from './metrics/metrics';
import { clientIp } from './net';
import type { Hub } from './realtime/hub';
import { authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';
import { matchRoutes } from './routes/matches';
import { simulateRoutes } from './routes/simulate';
import { statusRoutes } from './routes/status';
import type { SimulatorManager } from './sim/manager';

export interface AppDeps {
  env: Env;
  store: Store;
  users: Users;
  hub: Hub;
  sims: SimulatorManager;
  metrics: Metrics;
}

export function createServer(env: Env): FastifyInstance {
  return Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: 'info' },
    bodyLimit: 16 * 1024,
    requestIdHeader: 'x-request-id',
    // the uptime pings would drown out everything else
    logController: new LogController({
      disableRequestLogging: (request) => request.url === '/api/health',
    }),
  });
}

export async function registerRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  const { env, store, users, hub, sims, metrics } = deps;

  app.decorateRequest('user', null);
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  useErrorShape(app);
  acceptEmptyJson(app);

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: env.CORS_ORIGINS,
    methods: ['GET', 'POST', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (request) => clientIp(request.headers, request.ip),
  });

  const tokens = new Tokens(env.JWT_SECRET);
  const guards = createGuards(tokens, users);
  healthRoutes(app, store, sims);
  authRoutes(app, users, tokens, env.AUTH_ATTEMPTS_PER_MIN);
  matchRoutes(app, hub, sims);
  simulateRoutes(app, guards, sims);
  statusRoutes(app, hub, sims, metrics);
}

/** Every error leaves as { error: "<code>", message: "<for humans>" }. */
function useErrorShape(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: 'not_found', message: 'Nothing lives at that address.' }),
  );

  app.setErrorHandler((err: FastifyError | HttpError | ZodError, request, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: err.code, message: err.message, ...err.extra });
    }
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const field = issue?.path.join('.') ?? '';
      const message = `${field || 'body'}: ${issue?.message ?? 'is not valid'}`;
      return reply.code(400).send({ error: 'bad_request', field, message });
    }
    const status = err.statusCode ?? 500;
    if (status === 429) {
      const message = 'Too many attempts. Wait a minute and try again.';
      return reply.code(429).send({ error: 'rate_limited', message });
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
