'use client';

import type { ReactNode } from 'react';
import { Brand } from '@/components/Brand';
import { FitText } from '@/components/FitText';
import { Footer } from '@/components/Footer';
import { Menu } from '@/components/Menu';
import { LazyPortrait } from '@/components/LazyPortrait';
import { getStatus, type ServerStatus } from '@/lib/api';
import { plural } from '@/lib/feed';
import { worldOf } from '@/lib/teams';
import { duration } from '@/lib/time';
import { useLatest } from '@/lib/useLatest';
import { usePageColour } from '@/lib/usePageColour';
import { Crowd } from './Crowd';

/** The contest gives every ball one second to reach every fan. */
const LIMIT_MS = 1000;
const LATE_MS = 10_000;

function stateOf(status: ServerStatus | null, failed: boolean): { word: string; line: string } {
  if (failed)
    return { word: 'RAIN', line: "The server isn't answering. Trying again every 2 seconds." };
  if (!status) return { word: 'COVERS', line: 'Asking the server how it is.' };
  const { paused, lastBallAgoMs } = status.sim;
  if (paused) return { word: 'DRINKS', line: 'An admin has paused the match.' };
  if (lastBallAgoMs === null || lastBallAgoMs > LATE_MS) {
    return { word: 'DELAY', line: 'The server is up, but no ball has been bowled for a while.' };
  }
  return { word: 'PLAY', line: `Last ball ${(lastBallAgoMs / 1000).toFixed(1)} s ago.` };
}

/** How the server is doing, said the way a ground would say it. */
export function StatusBoard({ first }: { first: ServerStatus | null }) {
  const { data: status, failed } = useLatest(() => getStatus(), 2_000, first);
  const { word, line } = stateOf(status, failed);
  // green while all is well, pink when it is not
  const [home, away] = word === 'PLAY' || !status ? ['DEL', 'SUM'] : ['SUM', 'DEL'];
  usePageColour(home);
  return (
    <div className="min-h-svh bg-sheet text-ink" style={worldOf(home, away)}>
      {/* a full screen tall, so numbers that arrive late never push the footer around */}
      <main className="min-h-svh">
        <div
          data-team={home}
          className="weave overflow-hidden bg-field px-4 pt-1 pb-8 text-on sm:px-6"
        >
          {/* someone is batting while there is play, and an umpire waits while there is not */}
          <LazyPortrait
            role={word === 'PLAY' ? 'batter' : 'umpire'}
            team={home}
            name="Status"
            pose={word === 'PLAY' ? 'driving' : 'at ease'}
            sideOn={word === 'PLAY'}
            from={0.5}
            to={2.35}
            className="absolute right-0 bottom-0 hidden h-[92%] w-96 md:block"
          />
          <div className="relative flex items-center justify-between">
            <Brand />
            <Menu />
          </div>
          <h1 className="mt-6 heading">Server status</h1>
          <div className="mt-5 max-w-4xl">
            <FitText key={word} text={word} size={34} />
          </div>
          <p role="status" className="mt-6 text-lg font-semibold">
            <span className="sr-only">{word}. </span>
            {line}
          </p>
        </div>
        {status && <Numbers status={status} />}
      </main>
      <Footer />
    </div>
  );
}

function Numbers({ status }: { status: ServerStatus }) {
  const { ws, latency, db, sim } = status;
  const spent = latency.tickToSendMs.p95 ?? 0;
  return (
    <>
      <section aria-labelledby="fans" className="bg-shade px-4 pt-10 pb-8 text-on sm:px-6">
        <h2 id="fans" className="heading">
          {plural(ws.connected, 'fan')} connected
        </h2>
        <p className="mt-1">One lit seat each. The most at once was {ws.peak}.</p>
        <Crowd lit={ws.connected} />
      </section>

      <section aria-labelledby="second" className="overflow-hidden px-4 pt-10 pb-12 sm:px-6">
        <h2 id="second" className="heading">
          What we do with one second
        </h2>
        <p className="mt-1 max-w-[60ch]">
          A ball has one second to reach every fan. This is how much of it the server uses, for 95
          of every 100 balls. The rest is left for the network.
        </p>
        <div className="mt-6 flex h-24 bg-tint lean">
          <span
            className="block min-w-1 origin-left bg-pop transition-[width] duration-500"
            style={{ width: `${Math.min(100, (spent / LIMIT_MS) * 100)}%` }}
          />
        </div>
        <p className="mt-4 text-5xl big-narrow">{Math.round(spent)} of 1000 ms</p>
      </section>

      <dl className="grid gap-x-10 bg-ink px-4 py-10 text-sheet sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
        <Row label="Saving a ball, usually">{ms(db.insertMs.p50)}</Row>
        <Row label="Saving a ball, slowest 5%">{ms(db.insertMs.p95)}</Row>
        <Row label="Handing it to every fan">{ms(latency.broadcastLoopMs.p95)}</Row>
        <Row label="Balls resent after a dropout">{count(ws.replayBallsServed)}</Row>
        <Row label="Balls that failed to save">{count(db.persistFailures)}</Row>
        <Row label="Fans too slow to keep up">{count(ws.slowConsumerCloses)}</Row>
        <Row label="Balls bowled so far">{count(sim.lastSeq)}</Row>
        <Row label="Up for">{duration(status.uptimeS * 1000)}</Row>
        <Row label="Memory">{status.memoryMb} MB</Row>
        <Row label="Where it runs">{status.region}</Row>
        <Row label="Version">{status.commit}</Row>
        <Row label="Node">{status.nodeVersion}</Row>
      </dl>
    </>
  );
}

const ms = (value: number | null) => (value === null ? 'no data yet' : `${value.toFixed(1)} ms`);
const count = (value: number) => value.toLocaleString('en-IN');

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5">
    <dt>{label}</dt>
    <dd className="text-2xl big-narrow">{children}</dd>
  </div>
);
