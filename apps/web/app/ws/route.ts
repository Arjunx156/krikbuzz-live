import { once } from 'node:events';
import { upgradeWebSocket } from '@vercel/functions';
import { WebSocket } from 'ws';
import { WS_URL } from '@/lib/config';

/** Vercel closes a socket after this many seconds. Whoever is on it reconnects with `since`. */
export const maxDuration = 300;

const refuse = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status });

/**
 * The match page opens its socket on the server itself, which is one hop less. This is for anybody
 * who only has the address of the site: every message goes through as it is, both ways.
 */
export async function GET(request: Request) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return refuse(426, 'upgrade_required', 'Open this address with a WebSocket.');
  }

  // Into the match first, and only then is the fan let in. The other way round, a ball bowled in
  // between would reach them late.
  const server = new WebSocket(WS_URL + new URL(request.url).search);
  server.on('open', () => server.pause()); // what it sends now waits for the fan
  try {
    await once(server, 'open');
  } catch {
    return refuse(502, 'server_unreachable', 'The match server did not answer. Try again.');
  }
  server.on('error', () => {}); // a close always follows

  return upgradeWebSocket((fan) => {
    server.on('message', (data: Buffer) => fan.send(data.toString()));
    server.on('close', (code, reason) => {
      // our own codes start at 4000, and the one for a lost connection may not be sent on
      fan.close(code >= 4000 ? code : 1011, reason.toString());
    });
    fan.on('message', (data: Buffer) => server.send(data.toString()));
    fan.on('close', () => server.close());
    fan.on('error', () => {});
    server.resume();
  });
}
