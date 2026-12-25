import type { AddressInfo } from 'node:net';
import type { Ball } from '@krikbuzz/shared';
import { Asker } from './ai/ask';
import { Commentator } from './ai/commentary';
import { Highlights } from './ai/highlights';
import { createLlm } from './ai/llm';
import { Moderator } from './ai/moderation';
import { createServer, registerRoutes } from './app';
import { Users } from './auth/users';
import { Chat } from './chat/service';
import { FanStore } from './db/fans';
import { createPool, waitForDb } from './db/pool';
import { Store } from './db/queries';
import { Subscriptions } from './db/subscriptions';
import type { Env } from './env';
import { Metrics } from './metrics/metrics';
import { Predictions } from './predictions/service';
import { WicketAlerts } from './push/alerts';
import { pushKeys } from './push/keys';
import { noBus, openBus, type BusMessage } from './realtime/bus';
import { Hub } from './realtime/hub';
import { Snapshots } from './realtime/snapshot';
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
  // servers that share a database show the same matches, so they are the ones that should talk
  const channel = `krikbuzz${new URL(env.DATABASE_URL).pathname}`;
  const bus = env.REDIS_URL ? await openBus(env.REDIS_URL, channel, app.log) : noBus;
  const hub = new Hub(store, metrics, env.RING_BUFFER_SIZE, bus);

  const fans = new FanStore(pool);
  const llm = createLlm(env, app.log);
  const predictions = new Predictions(fans, hub);
  const commentator = new Commentator(llm, store, hub, metrics, app.log);
  const highlights = new Highlights(llm, hub, app.log);
  const chat = new Chat(fans, hub, new Moderator(llm), metrics, app.log);
  const asker = new Asker(llm, fans, metrics, app.log);
  const snapshots = new Snapshots(hub);
  const subscriptions = new Subscriptions(pool);
  const alerts = new WicketAlerts(pushKeys(env.JWT_SECRET), subscriptions, hub, metrics, app.log);

  /** Everything that follows a ball. None of it is awaited, so none of it can hold up the next. */
  function afterBall(ball: Ball): void {
    commentator.afterBall(ball);
    const failed = (err: unknown) => app.log.error({ err, seq: ball.seq }, 'after_ball_failed');
    predictions.afterBall(ball).catch(failed);
    highlights.afterBall(ball).catch(failed);
    alerts.afterBall(ball).catch(failed);
  }

  /** So a new match under an old id does not start with somebody else's leaderboard. */
  function afterRemoval(matchId: string): void {
    predictions.forget(matchId);
    highlights.forget(matchId);
    snapshots.forget(matchId);
    subscriptions.forgetMatch(matchId).catch((err: unknown) => {
      app.log.warn({ err, matchId }, 'forget_match_failed');
    });
  }

  const lineFor = (ball: Ball) => commentator.lineFor(ball);

  const { SIM_SEED: seed, RING_BUFFER_SIZE: ringSize } = env;
  const sims = new SimulatorManager(
    { store, hub, bus, metrics, log: app.log, seed, ringSize, lineFor, afterBall, afterRemoval },
    env.SIM_BALL_MS,
  );
  await sims.load();

  /** What the other servers say, when there are any. */
  async function hear(message: BusMessage, from: string): Promise<void> {
    if (message.kind === 'ball') await sims.follow(message.ball);
    if (message.kind === 'control') await sims.apply(message.matchId, message.body);
    if (message.kind === 'viewers') hub.hearViewers(from, message.viewers);
    if (message.kind === 'event') {
      const { matchId, event } = message;
      hub.deliver(matchId, event);
      // these two are asked for over HTTP as well, and we have not worked them out ourselves
      if (event.type === 'leaderboard') await predictions.refresh(matchId);
      if (event.type === 'innings_summary') highlights.keep(matchId, event);
    }
  }
  bus.listen(hear);

  for (const { id } of sims.summaries()) {
    await predictions.settle(id, sims.get(id).lastBall);
    highlights.restore(id);
  }

  await registerRoutes(app, {
    env,
    store,
    users,
    hub,
    sims,
    metrics,
    predictions,
    chat,
    asker,
    highlights,
    snapshots,
    alerts,
    llm,
  });
  app.server.on('upgrade', (request, socket, head) => hub.handleUpgrade(request, socket, head));
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  if (env.SIM_AUTOSTART) sims.startAll();

  // hourly, so each delete is small
  async function cleanUp(): Promise<void> {
    const balls = await store.deleteOldInstances(env.RETAIN_INSTANCES);
    await fans.cleanUp();
    app.log.info({ balls }, 'clean_up_done');
  }
  const retention = setInterval(() => {
    cleanUp().catch((err: unknown) => app.log.warn({ err }, 'clean_up_failed'));
  }, RETENTION_MS);

  /** Order matters: finish the current ball, tell clients to reconnect, then let go of the db. */
  async function close(): Promise<void> {
    clearInterval(retention);
    await sims.stopAll();
    commentator.close();
    hub.close();
    bus.close();
    await app.close();
    await pool.end();
  }

  const { port } = app.server.address() as AddressInfo;
  return { app, hub, sims, store, fans, users, metrics, port, close };
}
