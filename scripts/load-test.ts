// Opens many plain WebSocket clients against a server and checks the realtime promise:
// every ball reaches every client within a second, in order, with no gaps or repeats.
//
//   pnpm load --url wss://host/ws --clients 100 --seconds 60
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { WebSocket } from 'ws';

const { values: args } = parseArgs({
  // pnpm passes a bare "--" through, which parseArgs would treat as the end of the options
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    url: { type: 'string', default: 'ws://localhost:8080/ws' },
    match: { type: 'string', default: 'demo' },
    clients: { type: 'string', default: '100' },
    seconds: { type: 'string', default: '60' },
    churn: { type: 'string', default: '20' },
    report: { type: 'string' },
  },
});

// ballGap is the contest's rule: a ball at least every 3 seconds
const LIMITS = { p95: 300, max: 1000, reconnect: 1000, coldJoin: 1000, ballGap: 3000 };
const COLD_CLIENTS = 5;
const COLD_BALLS = 50;
const OFFLINE_MS = 7_500; // three balls at the normal pace

interface Message {
  type: string;
  seq?: number;
  sentAt?: number;
  t?: number;
  serverTime?: number;
  replayed?: number;
}

const percentile = (values: number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0);
};

/**
 * How far the server's clock is ahead of ours. A ping only pins this down to within its round
 * trip, so the fastest one seen by any client wins. Slow ones say more about load than clocks.
 */
const clock = { offset: 0, roundTrip: Infinity };
const PING_EVERY_MS = 5_000;

/** One fan. Survives a disconnect the way the real client does: reconnect with the last seq. */
class Fan {
  lastSeq: number;
  balls = 0;
  gaps = 0;
  repeats = 0;
  /** Our receive time minus the server's send time, before correcting for the clocks. */
  delays: { seq: number; ms: number }[] = [];
  /** Server send times of live balls, to see whether any were bowled late. */
  sentAt: number[] = [];
  /** Connect to replay_done, for each connection that had something to replay. */
  replays: { ms: number; balls: number }[] = [];
  private pinger: NodeJS.Timeout | undefined;
  private live = false;
  private ws!: WebSocket;

  constructor(since: number) {
    this.lastSeq = since;
  }

  async connect(): Promise<void> {
    this.live = false;
    this.ws = new WebSocket(`${args.url}?matchId=${args.match}&since=${this.lastSeq}`);
    let openedAt = 0;
    const ready = new Promise<void>((resolve, reject) => {
      this.ws.on('open', () => {
        openedAt = performance.now();
        this.ping();
        this.pinger = setInterval(() => this.ping(), PING_EVERY_MS);
      });
      this.ws.on('message', (data: Buffer) => {
        const message = JSON.parse(data.toString()) as Message;
        if (message.type === 'replay_done') {
          const balls = message.replayed ?? 0;
          if (balls > 0) this.replays.push({ ms: performance.now() - openedAt, balls });
          this.live = true;
          resolve();
        } else this.receive(message);
      });
      this.ws.on('error', reject);
      this.ws.on('close', () => {
        clearInterval(this.pinger);
        reject(new Error('closed before replay_done'));
      });
    });
    await ready;
  }

  private ping(): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    }
  }

  private receive({ type, seq, sentAt, t, serverTime }: Message): void {
    const now = Date.now();
    if (type === 'pong' && now - t! < clock.roundTrip) {
      clock.roundTrip = now - t!;
      clock.offset = serverTime! - (t! + now) / 2;
    }
    if (type !== 'ball') return;
    this.balls += 1;
    if (seq! <= this.lastSeq) this.repeats += 1;
    else if (seq! > this.lastSeq + 1) this.gaps += 1;
    this.lastSeq = Math.max(this.lastSeq, seq!);
    // replayed balls are old by design, so only live ones count towards latency
    if (this.live) {
      this.sentAt.push(sentAt!);
      this.delays.push({ seq: seq!, ms: now - sentAt! });
    }
  }

  drop(): void {
    this.ws.terminate(); // no goodbye, like a phone losing signal
  }

  close(): void {
    this.ws.close();
  }
}

async function currentSeq(): Promise<number> {
  const base = args.url.replace(/^ws/, 'http').replace(/\/ws$/, '');
  const response = await fetch(`${base}/api/matches`);
  const { matches } = (await response.json()) as { matches: { id: string; lastSeq: number }[] };
  const match = matches.find((m) => m.id === args.match);
  if (!match) throw new Error(`no match called ${args.match}`);
  return match.lastSeq;
}

const seconds = Number(args.seconds);
const start = await currentSeq();
const fans = Array.from({ length: Number(args.clients) }, () => new Fan(start));
console.log(`${fans.length} clients on ${args.url} for ${seconds} s, starting at seq ${start}`);

await Promise.all(fans.map((fan, i) => sleep(i * 20).then(() => fan.connect())));
const connectedAt = performance.now();

// someone who has been away for a while
const coldStart = Math.max(0, (await currentSeq()) - COLD_BALLS);
const cold = Array.from({ length: COLD_CLIENTS }, () => new Fan(coldStart));
await Promise.all(cold.map((fan) => fan.connect()));
cold.forEach((fan) => fan.close());

// a third of the way in, some fans lose signal for three balls and come back
await sleep((seconds * 1000) / 3);
const churned = fans.slice(0, Number(args.churn));
churned.forEach((fan) => fan.drop());
await sleep(OFFLINE_MS);
await Promise.all(churned.map((fan) => fan.connect()));

await sleep(Math.max(0, seconds * 1000 - (performance.now() - connectedAt)));
// let a ball that is mid-flight reach everyone before comparing
await sleep(1000);
const lastSeqs = new Set(fans.map((fan) => fan.lastSeq));
fans.forEach((fan) => fan.close());

const everyone = [...fans, ...cold];
const latencies = fans.flatMap((fan) => fan.delays.map(({ ms }) => ms + clock.offset));
const sum = (pick: (fan: Fan) => number) => everyone.reduce((total, fan) => total + pick(fan), 0);
const slowest = (list: Fan[]) =>
  Math.round(Math.max(...list.flatMap((f) => f.replays.map((r) => r.ms))));

// A late ball is the server's fault if it was late for everyone, and the connection's fault if
// other clients had it on time. The first client to get each ball tells the two apart.
const firstArrival = new Map<number, number>();
for (const { seq, ms } of fans.flatMap((fan) => fan.delays)) {
  firstArrival.set(seq, Math.min(firstArrival.get(seq) ?? Infinity, ms + clock.offset));
}
const isLate = (delay: { ms: number }) => delay.ms + clock.offset >= LIMITS.max;

// the last client is never dropped, so it saw every ball live
const sentAt = fans.at(-1)!.sentAt;
const ballGaps = sentAt.slice(1).map((at, i) => at - sentAt[i]!);

const result = {
  date: new Date().toISOString(),
  clients: fans.length,
  seconds,
  ballsPerClient: Math.max(...fans.map((fan) => fan.lastSeq)) - start,
  deliveries: sum((fan) => fan.balls),
  p50: percentile(latencies, 50),
  p95: percentile(latencies, 95),
  p99: percentile(latencies, 99),
  max: percentile(latencies, 100),
  slowestFirstArrivalMs: Math.round(Math.max(...firstArrival.values())),
  clientsWithLateBalls: fans.filter((fan) => fan.delays.some(isLate)).length,
  clockErrorMs: Math.ceil(clock.roundTrip / 2),
  gaps: sum((fan) => fan.gaps),
  repeats: sum((fan) => fan.repeats),
  clientsBehindAtEnd: lastSeqs.size - 1,
  slowestBallGapMs: Math.max(...ballGaps),
  slowestReconnectMs: slowest(churned),
  slowestColdJoinMs: slowest(cold),
};

const checks: [string, boolean][] = [
  ['no gaps', result.gaps === 0],
  ['no repeats or reordering', result.repeats === 0],
  ['everyone ends on the same ball', result.clientsBehindAtEnd === 0],
  [`p95 under ${LIMITS.p95} ms`, latencies.length > 0 && result.p95 < LIMITS.p95],
  [`max under ${LIMITS.max} ms`, latencies.length > 0 && result.max < LIMITS.max],
  [`a ball at least every ${LIMITS.ballGap} ms`, result.slowestBallGapMs <= LIMITS.ballGap],
  [
    `${churned.length} dropped clients got a replay within ${LIMITS.reconnect} ms`,
    churned.every((fan) => fan.replays.length > 0) && result.slowestReconnectMs < LIMITS.reconnect,
  ],
  [
    `${COLD_BALLS} balls to a late joiner within ${LIMITS.coldJoin} ms`,
    cold.every((fan) => fan.balls >= Math.min(COLD_BALLS, start)) &&
      result.slowestColdJoinMs < LIMITS.coldJoin,
  ],
];

console.table(result);
for (const [name, ok] of checks) console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`);
if (args.report) {
  mkdirSync(dirname(args.report), { recursive: true });
  writeFileSync(args.report, JSON.stringify(result, null, 2) + '\n');
}
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
