import { upgradeWebSocket } from '@vercel/functions';
import { WebSocket } from 'ws';
import { WS_URL } from '@/lib/config';

/** Vercel closes a socket after this many seconds. Whoever is on it reconnects with `since`. */
export const maxDuration = 300;

/**
 * The match page opens its socket on the server itself, which is one hop less. This is for anybody
 * who only has the address of the site: every message goes through as it is, both ways.
 */
export function GET(request: Request) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    const message = 'Open this address with a WebSocket.';
    return Response.json({ error: 'upgrade_required', message }, { status: 426 });
  }

  return upgradeWebSocket((fan) => {
    const server = new WebSocket(WS_URL + new URL(request.url).search);
    server.on('message', (data: Buffer) => fan.send(data.toString()));
    server.on('close', (code, reason) => {
      // our own codes start at 4000, and the one for a lost connection may not be sent on
      fan.close(code >= 4000 ? code : 1011, reason.toString());
    });
    server.on('error', () => {}); // a close always follows

    fan.on('message', (data: Buffer) => {
      const pass = () => server.send(data.toString());
      if (server.readyState === WebSocket.OPEN) pass();
      else server.once('open', pass);
    });
    fan.on('close', () => server.close());
    fan.on('error', () => {});
  });
}
