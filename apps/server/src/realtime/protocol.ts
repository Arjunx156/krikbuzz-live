import type { ServerEvent } from '@krikbuzz/shared';
import type { WebSocket } from 'ws';

// close codes; the client reads these to decide whether reconnecting makes sense
export const CLOSE = {
  badParams: { code: 4000, reason: 'bad_params' },
  unknownMatch: { code: 4004, reason: 'unknown_match' },
  slowConsumer: { code: 4008, reason: 'slow_consumer' },
  restarting: { code: 4013, reason: 'server_restarting' },
  replayFailed: { code: 1011, reason: 'replay_failed' },
} as const;

/**
 * Closes, but says why in an ordinary message first. Render's proxy keeps close frames to itself
 * and leaves the client hanging for about 20 seconds. Messages do get through, so a client that
 * hears this one can hang up and act on the code at once.
 */
export function closeWith(ws: WebSocket, { code, reason }: (typeof CLOSE)[keyof typeof CLOSE]) {
  const goodbye: ServerEvent = { type: 'closing', code, reason };
  ws.send(JSON.stringify(goodbye));
  ws.close(code, reason);
}
