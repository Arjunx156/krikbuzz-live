import type { FastifyInstance } from 'fastify';
import type { Metrics, Reservoir } from '../metrics/metrics';
import type { Hub } from '../realtime/hub';
import { DEMO, type SimulatorManager } from '../sim/manager';

const percentiles = (r: Reservoir) => ({ p50: r.percentile(50), p95: r.percentile(95) });

/** Public numbers for the ops page. Nothing secret goes in here. */
export function statusRoutes(
  app: FastifyInstance,
  hub: Hub,
  sims: SimulatorManager,
  metrics: Metrics,
): void {
  app.get('/api/status', (_request, reply) =>
    reply.header('cache-control', 'no-store').send({
      uptimeS: Math.round(process.uptime()),
      region: process.env.RENDER_REGION ?? 'local',
      nodeVersion: process.version,
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev',
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      sim: sims.get(DEMO).status(),
      ws: {
        connected: hub.clientCount(),
        rooms: hub.viewers(),
        peak: metrics.peakClients,
        replaysServed: metrics.replaysServed,
        replayBallsServed: metrics.replayBallsServed,
        slowConsumerCloses: metrics.slowConsumerCloses,
      },
      latency: {
        broadcastLoopMs: percentiles(metrics.broadcastLoopMs),
        tickToSendMs: percentiles(metrics.tickToSendMs),
      },
      db: {
        insertMs: percentiles(metrics.insertMs),
        persistFailures: metrics.persistFailures,
        writeConflicts: metrics.writeConflicts,
        tickOverruns: metrics.tickOverruns,
      },
    }),
  );
}
