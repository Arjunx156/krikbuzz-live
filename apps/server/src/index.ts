import { loadEnv } from './env';
import { startServer } from './server';

const SHUTDOWN_LIMIT_MS = 10_000;

const starting = startServer(loadEnv());

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  const startedAt = performance.now();
  setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
  const { app, close } = await starting; // a host can change its mind before we are up
  app.log.info({ signal }, 'shutting_down');
  await close();
  app.log.info({ ms: Math.round(performance.now() - startedAt) }, 'shut_down');
  process.exit(0);
}

// every host sends this before a deploy or a restart
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
