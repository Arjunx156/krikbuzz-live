import type { AddressInfo } from 'node:net';
import { createServer, registerRoutes } from './app';
import { Users } from './auth/users';
import { createPool, waitForDb } from './db/pool';
import { Store } from './db/queries';
import type { Env } from './env';
import { Metrics } from './metrics/metrics';
import { Hub } from './realtime/hub';
import { SimulatorManager } from './sim/manager';

const RETENTION_MS = 60 * 60_000;

/** Wires everything together and starts listening. Used by index.ts and by the tests. */
export async function startServer(env: Env) {
  const app = createServer(env);
  const pool = createPool(env.DATABASE_URL);
  // an idle connection dropping is normal; without a listener it would crash the process
  pool.on('error', (err) => app.log.warn({ err }, 'db_idle_connection_lost'));
  await waitForDb(pool);

  const metrics = new Metrics();
  const store = new Store(pool);
  const users = new Users(pool);
  const hub = new Hub(store, metrics, env.RING_BUFFER_SIZE);
  const sims = new SimulatorManager(
    { store, hub, metrics, log: app.log, seed: env.SIM_SEED, ringSize: env.RING_BUFFER_SIZE },
    env.SIM_BALL_MS,
  );
  await sims.load();

  await registerRoutes(app, { env, store, users, hub, sims, metrics });
  app.server.on('upgrade', (request, socket, head) => hub.handleUpgrade(request, socket, head));
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  if (env.SIM_AUTOSTART) sims.startAll();

  // hourly, so each delete is small
  const retention = setInterval(() => {
    store.deleteOldInstances(env.RETAIN_INSTANCES).then(
      (deleted) => app.log.info({ deleted }, 'retention_done'),
      (err: unknown) => app.log.warn({ err }, 'retention_failed'),
    );
  }, RETENTION_MS);

  /** Order matters: finish the current ball, tell clients to reconnect, then let go of the db. */
  async function close(): Promise<void> {
    clearInterval(retention);
    await sims.stopAll();
    hub.close();
    await app.close();
    await pool.end();
  }

  const { port } = app.server.address() as AddressInfo;
  return { app, hub, sims, store, users, metrics, port, close };
}

export type RunningServer = Awaited<ReturnType<typeof startServer>>;
