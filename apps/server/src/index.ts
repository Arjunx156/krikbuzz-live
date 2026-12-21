import { loadEnv } from './env';
import { startServer } from './server';

const SHUTDOWN_LIMIT_MS = 10_000;

const server = await startServer(loadEnv());

let closing = false;
function shutdown(signal: string): void {
  if (closing) return;
  closing = true;
  const startedAt = performance.now();
  server.app.log.info({ signal }, 'shutting_down');
  setTimeout(() => process.exit(1), SHUTDOWN_LIMIT_MS).unref();
  server.close().then(
    () => {
      server.app.log.info({ ms: Math.round(performance.now() - startedAt) }, 'shut_down');
      process.exit(0);
    },
    () => process.exit(1),
  );
}

// Render sends SIGTERM on every deploy
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
