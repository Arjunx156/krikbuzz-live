import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Ball, ServerEvent, SimulateBody } from '@krikbuzz/shared';
import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';

const CONNECT_MS = 3_000;

/** What one server tells the others. */
export type BusMessage =
  | { kind: 'ball'; ball: Ball }
  | { kind: 'event'; matchId: string; event: ServerEvent }
  | { kind: 'viewers'; viewers: Record<string, number> }
  | { kind: 'control'; matchId: string; body: SimulateBody };

type Listener = (message: BusMessage, from: string) => Promise<void>;

/**
 * How several servers show one match. Whoever bowls a ball stores it and then tells the others,
 * and each of them passes it on to its own fans.
 *
 * Losing a message does no harm. The database decides which ball is next, so a server that missed
 * one notices at the next and reads it from there.
 */
export interface Bus {
  send: (message: BusMessage) => void;
  listen: (listener: Listener) => void;
  close: () => void;
}

/** One server on its own, like the live site, has nobody to tell. */
export const noBus: Bus = {
  send: () => undefined,
  listen: () => undefined,
  close: () => undefined,
};

/** Connects to Redis pub/sub. Only servers on the same channel hear each other. */
export async function openBus(url: string, channel: string, log: FastifyBaseLogger): Promise<Bus> {
  const me = randomUUID();
  let listener: Listener | undefined;

  // two connections, so that hearing and telling cannot hold each other up
  const incoming = new Redis(url, { maxRetriesPerRequest: null });
  // nothing is saved up while Redis is away: by the time it is back, it would be old news
  const outgoing = new Redis(url, { enableOfflineQueue: false });
  for (const redis of [incoming, outgoing]) {
    redis.on('error', (err) => log.warn({ err }, 'redis_unreachable'));
  }

  incoming.on('message', (_channel: string, text: string) => {
    const { from, message } = JSON.parse(text) as { from: string; message: BusMessage };
    if (from === me) return;
    listener?.(message, from).catch((err: unknown) => {
      log.warn({ err, kind: message.kind }, 'bus_message_failed');
    });
  });

  // if Redis is down the match starts without it, and joins in when it is back
  const ready = [
    incoming.subscribe(channel),
    new Promise((resolve) => void outgoing.once('ready', resolve)),
  ];
  await Promise.race([Promise.all(ready), sleep(CONNECT_MS)]);

  return {
    send(message) {
      outgoing.publish(channel, JSON.stringify({ from: me, message })).catch(() => {
        // Redis is away, which the log says already
      });
    },
    listen(newListener) {
      listener = newListener;
    },
    close() {
      incoming.disconnect();
      outgoing.disconnect();
    },
  };
}
