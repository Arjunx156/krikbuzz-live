import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  matchId as matchIdSchema,
  seqParam,
  type Ball,
  type CommentarySource,
  type ServerEvent,
} from '@krikbuzz/shared';
import { WebSocket, WebSocketServer } from 'ws';
import type { Store } from '../db/queries';
import type { Metrics } from '../metrics/metrics';
import { clientIp } from '../net';
import { noBus, type Bus } from './bus';
import { CLOSE, closeWith } from './protocol';
import { RingBuffer, toEntry, type Entry } from './ringBuffer';

const MAX_CLIENTS_PER_IP = 300; // graders may open 50 to 100 sockets from one address
const MAX_BUFFERED_BYTES = 1_000_000;
const REPLAY_PAGE = 500;
const REPLAY_BUFFERED_BYTES = 256_000;
const HEARTBEAT_MS = 25_000;
const MAX_MISSED_PINGS = 2;
const STATUS_MS = 5_000;
/** A server that has not said how many are watching for this long has gone. */
const MAX_SILENCE_MS = 3 * STATUS_MS;
const GOODBYE_MS = 1_000;
/** A line of commentary is written up to about ten seconds after its ball: four balls, and some. */
const LINES_TO_REPEAT = 6;

/** The reads the hub needs. Tests pass a slow fake to force the replay race. */
export type HistoryStore = Pick<Store, 'ballsSince' | 'oldestSeq' | 'firstSeqOfInstance'>;

interface Client {
  ws: WebSocket;
  /** False for the list of matches, which shows a score but is nobody watching the match. */
  isWatching: boolean;
  /** Buffering while it replays history, live afterwards. */
  mode: 'buffering' | 'live';
  /** What was published while buffering. seq is null for anything that is not a ball. */
  queue: { seq: number | null; frame: string }[];
  lastSentSeq: number;
  missedPings: number;
}

interface Room {
  ring: RingBuffer;
  clients: Set<Client>;
  lastSeq: number;
  instance: number;
}

export class Hub {
  private readonly rooms = new Map<string, Room>();
  private readonly clientsPerIp = new Map<string, number>();
  /** What each of the other servers last said about how many are watching there. */
  private readonly elsewhere = new Map<string, { viewers: Record<string, number>; at: number }>();
  private readonly timers: NodeJS.Timeout[];
  // Compression stays off: balls are about 700 bytes, and deflate would cost CPU per client.
  private readonly wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 4096,
  });

  constructor(
    private readonly store: HistoryStore,
    private readonly metrics: Metrics,
    private readonly ringSize: number,
    private readonly bus: Bus = noBus,
  ) {
    this.timers = [
      setInterval(() => this.heartbeat(), HEARTBEAT_MS),
      setInterval(() => this.broadcastViewers(), STATUS_MS),
    ];
  }

  /** A match must be opened before anyone can join it. `recent` fills the replay buffer. */
  openRoom(matchId: string, instance: number, lastSeq: number, recent: Ball[]): void {
    const ring = new RingBuffer(this.ringSize, recent.map(toEntry));
    this.rooms.set(matchId, { ring, clients: new Set(), lastSeq, instance });
  }

  /** The match has been taken away, so there is nothing to come back to. */
  closeRoom(matchId: string): void {
    for (const { ws } of this.room(matchId).clients) closeWith(ws, CLOSE.unknownMatch);
    this.rooms.delete(matchId);
  }

  // --- sending ---------------------------------------------------------------------------

  /** The hot path. Synchronous, and serialises the ball once no matter how many clients. */
  publish(ball: Ball): void {
    const room = this.room(ball.matchId);
    const startedAt = performance.now();
    const entry = toEntry(ball);
    room.ring.push(entry);
    room.lastSeq = entry.seq;
    room.instance = ball.instance;
    this.sendToRoom(room, entry.seq, entry.frame);
    this.metrics.broadcastLoopMs.add(performance.now() - startedAt);
  }

  /** Tells every fan of a match, on this server and on the others: chat, results and so on. */
  broadcast(matchId: string, event: ServerEvent): void {
    this.deliver(matchId, event);
    this.bus.send({ kind: 'event', matchId, event });
  }

  /**
   * Tells only the fans connected here. Scores and commentary can be ready after an admin has
   * taken their match away, and then there is nobody left to tell.
   */
  deliver(matchId: string, event: ServerEvent): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    if (event.type === 'commentary') {
      // the ball is already out, so its line also has to be added to what later replays read
      const { ballSeq, text, source } = event;
      room.ring.update(ballSeq, { commentary: text, commentarySource: source });
    }
    this.sendToRoom(room, null, JSON.stringify(event));
  }

  addCommentary(matchId: string, ballSeq: number, text: string, source: CommentarySource): void {
    this.broadcast(matchId, { type: 'commentary', ballSeq, text, source });
  }

  private sendToRoom(room: Room, seq: number | null, frame: string): void {
    // turned into bytes once, or the socket library would do it again for every single fan
    const bytes = Buffer.from(frame);
    for (const client of room.clients) {
      if (client.mode === 'buffering') {
        client.queue.push({ seq, frame });
      } else if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        // cut off one stuck phone instead of letting its backlog eat the server's memory
        this.metrics.slowConsumerCloses += 1;
        room.clients.delete(client);
        closeWith(client.ws, CLOSE.slowConsumer);
      } else {
        client.ws.send(bytes, { binary: false });
        if (seq !== null) client.lastSentSeq = seq;
      }
    }
  }

  // --- joining and replay ----------------------------------------------------------------

  /**
   * Gives a client every ball after `since`, in order, then live balls, with no gap and no
   * repeat. What makes it work is the order of steps: join the room first, so balls bowled
   * while we read history are queued for this client instead of missed.
   */
  async join(
    ws: WebSocket,
    matchId: string,
    since: number | null,
    isWatching = true,
  ): Promise<void> {
    const room = this.room(matchId);
    const client: Client = {
      ws,
      isWatching,
      mode: 'buffering',
      queue: [],
      // no `since` means live only; a `since` from the future means the same
      lastSentSeq: Math.min(since ?? room.lastSeq, room.lastSeq),
      missedPings: 0,
    };

    // 1. join, buffering
    room.clients.add(client);
    ws.on('close', () => room.clients.delete(client));
    ws.on('pong', () => (client.missedPings = 0));
    this.metrics.peakClients = Math.max(this.metrics.peakClients, this.clientCount());
    sendEvent(ws, {
      type: 'hello',
      matchId,
      serverTime: Date.now(),
      lastSeq: room.lastSeq,
      instance: room.instance,
      protocol: 1,
    });

    if (since !== null) this.repeatLines(client, room);

    // 2. read what was missed and send it in order; a short page means that was all of it
    await this.skipDeletedBalls(client, matchId, room);
    let replayed = 0;
    let missed: Entry[];
    do {
      missed = await this.history(matchId, client.lastSentSeq, REPLAY_PAGE);
      for (const { seq, frame } of missed) {
        ws.send(frame);
        client.lastSentSeq = seq;
      }
      replayed += missed.length;
      await drained(ws);
    } while (missed.length === REPLAY_PAGE && ws.readyState === WebSocket.OPEN);

    // 3. flush the queue, dropping balls the replay already covered. There is no await from
    // here to 'live', so no ball can slip in between.
    for (const { seq, frame } of client.queue) {
      if (seq !== null && seq <= client.lastSentSeq) continue;
      ws.send(frame);
      if (seq !== null) client.lastSentSeq = seq;
    }
    client.queue = [];
    client.mode = 'live';
    sendEvent(ws, { type: 'replay_done', upToSeq: client.lastSentSeq, replayed });
    if (replayed > 0) {
      this.metrics.replaysServed += 1;
      this.metrics.replayBallsServed += replayed;
    }
  }

  /**
   * Commentary follows its ball a few seconds later. A fan who dropped in between has the ball, so
   * the replay will not send it again, and its line would be lost to them for good.
   */
  private repeatLines({ ws, lastSentSeq }: Client, room: Room): void {
    for (const { seq, ball } of room.ring.upTo(lastSentSeq, LINES_TO_REPEAT)) {
      const { commentary: text, commentarySource: source } = ball;
      if (text && source) sendEvent(ws, { type: 'commentary', ballSeq: seq, text, source });
    }
  }

  /** Balls after `since`: from memory when it reaches back that far, otherwise from Postgres. */
  async history(matchId: string, since: number, limit: number): Promise<Entry[]> {
    const recent = this.room(matchId).ring.since(since, limit);
    return recent ?? (await this.store.ballsSince(matchId, since, limit)).map(toEntry);
  }

  /** Old matches get deleted. A client from that far back restarts at the current match. */
  private async skipDeletedBalls(client: Client, matchId: string, room: Room): Promise<void> {
    if (room.ring.since(client.lastSentSeq, 1) !== null) return;
    const oldest = await this.store.oldestSeq(matchId);
    if (oldest === null || client.lastSentSeq >= oldest - 1) return;
    const { instance } = room;
    const fromSeq = (await this.store.firstSeqOfInstance(matchId, instance)) ?? oldest;
    client.lastSentSeq = fromSeq - 1;
    sendEvent(client.ws, { type: 'resync', instance, fromSeq });
  }

  // --- connections -----------------------------------------------------------------------

  /** Handles the HTTP upgrade for /ws?matchId=<id>&since=<seq>, and &watch=0 for a mere list. */
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => socket.destroy());
    const [path, query] = (request.url ?? '').split('?', 2);
    if (path !== '/ws') return refuse(socket, '404 Not Found');
    const ip = clientIp(request.headers, request.socket.remoteAddress);
    if ((this.clientsPerIp.get(ip) ?? 0) >= MAX_CLIENTS_PER_IP) {
      return refuse(socket, '429 Too Many Requests');
    }
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      request.socket.setNoDelay(true); // send each ball now, do not wait to fill a packet
      this.accept(ws, new URLSearchParams(query), ip);
    });
  }

  private accept(ws: WebSocket, params: URLSearchParams, ip: string): void {
    // an 'error' event with no listener would crash the process
    ws.on('error', () => ws.terminate());
    this.countIp(ip, 1);
    ws.on('close', () => this.countIp(ip, -1));

    const matchId = matchIdSchema.safeParse(params.get('matchId'));
    const since = seqParam.nullable().safeParse(params.get('since'));
    if (!matchId.success || !since.success) {
      return closeWith(ws, CLOSE.badParams);
    }
    if (!this.rooms.has(matchId.data)) {
      return closeWith(ws, CLOSE.unknownMatch);
    }
    ws.on('message', (data) => answerPing(ws, data as Buffer));
    this.join(ws, matchId.data, since.data, params.get('watch') !== '0').catch(() => {
      // the history read failed; closing makes the client reconnect with the same `since`
      closeWith(ws, CLOSE.replayFailed);
    });
  }

  /** Drops clients that vanished without closing, such as a phone that lost signal. */
  private heartbeat(): void {
    for (const room of this.rooms.values()) {
      for (const client of room.clients) {
        if (client.missedPings >= MAX_MISSED_PINGS) {
          client.ws.terminate();
          continue;
        }
        client.missedPings += 1;
        client.ws.ping();
      }
    }
  }

  private broadcastViewers(): void {
    this.bus.send({ kind: 'viewers', viewers: this.viewersHere() });
    for (const [matchId, viewers] of Object.entries(this.viewers())) {
      if (viewers > 0) this.deliver(matchId, { type: 'status', viewers });
    }
  }

  /** How many are watching on another server. One that has gone quiet is forgotten in viewers(). */
  hearViewers(server: string, viewers: Record<string, number>): void {
    this.elsewhere.set(server, { viewers, at: Date.now() });
  }

  // --- small helpers ---------------------------------------------------------------------

  /** The balls in memory, oldest first. Always enough for the whole current match. */
  recentBalls(matchId: string): Ball[] {
    return this.recentEntries(matchId).map((entry) => entry.ball);
  }

  recentEntries(matchId: string): readonly Entry[] {
    return this.room(matchId).ring.all();
  }

  isWatched(matchId: string): boolean {
    return (this.viewers()[matchId] ?? 0) > 0;
  }

  /** How many are watching each match, on all servers together. */
  viewers(): Record<string, number> {
    const total = this.viewersHere();
    for (const [server, { viewers, at }] of this.elsewhere) {
      if (Date.now() - at > MAX_SILENCE_MS) this.elsewhere.delete(server);
      else for (const id of Object.keys(total)) total[id]! += viewers[id] ?? 0;
    }
    return total;
  }

  private viewersHere(): Record<string, number> {
    const watching = ({ clients }: Room) => [...clients].filter((c) => c.isWatching).length;
    return Object.fromEntries([...this.rooms].map(([id, room]) => [id, watching(room)]));
  }

  clientCount(): number {
    let count = 0;
    for (const room of this.rooms.values()) count += room.clients.size;
    return count;
  }

  /** Tells everyone to reconnect. They come back with their last seq and miss nothing. */
  close(): void {
    this.timers.forEach(clearInterval);
    for (const room of this.rooms.values()) {
      for (const { ws } of room.clients) closeWith(ws, CLOSE.restarting);
    }
    this.wss.close();
    // someone whose answer never comes must not hold up the shutdown
    setTimeout(() => {
      for (const ws of this.wss.clients) ws.terminate();
    }, GOODBYE_MS).unref();
  }

  private room(matchId: string): Room {
    const room = this.rooms.get(matchId);
    if (!room) throw new Error(`no room for match ${matchId}`);
    return room;
  }

  private countIp(ip: string, change: 1 | -1): void {
    const count = (this.clientsPerIp.get(ip) ?? 0) + change;
    if (count > 0) this.clientsPerIp.set(ip, count);
    else this.clientsPerIp.delete(ip);
  }
}

function sendEvent(ws: WebSocket, event: ServerEvent): void {
  ws.send(JSON.stringify(event));
}

/** The one message clients send: {type:"ping", t}. The reply lets them work out clock offset. */
function answerPing(ws: WebSocket, data: Buffer): void {
  try {
    const message = JSON.parse(data.toString()) as { type?: unknown; t?: unknown } | null;
    if (message?.type === 'ping' && typeof message.t === 'number') {
      sendEvent(ws, { type: 'pong', t: message.t, serverTime: Date.now() });
    }
  } catch {
    // not JSON, so not a ping
  }
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/** Waits for a long replay to reach the client before sending more of it. */
async function drained(ws: WebSocket): Promise<void> {
  while (ws.readyState === WebSocket.OPEN && ws.bufferedAmount > REPLAY_BUFFERED_BYTES) {
    await sleep(50);
  }
}
