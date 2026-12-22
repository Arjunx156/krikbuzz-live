'use client';

import { plural } from '@krikbuzz/shared';
import type { ReactNode } from 'react';
import { Brand } from '@/components/Brand';
import { Footer } from '@/components/Footer';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { getStatus, type ServerStatus } from '@/lib/api';
import { worldOf } from '@/lib/teams';
import { duration } from '@/lib/time';
import { useLatest } from '@/lib/useLatest';

const LATE_MS = 10_000;

function stateOf(status: ServerStatus | null, failed: boolean): { word: string; line: string } {
  if (failed) {
    return { word: 'No answer', line: "The server isn't replying. Trying again every 2 seconds." };
  }
  if (!status) return { word: 'Checking', line: 'Asking the server how it is.' };
  const { paused, lastBallAgoMs } = status.sim;
  if (paused) return { word: 'Paused', line: 'An admin has paused the match.' };
  if (lastBallAgoMs === null || lastBallAgoMs > LATE_MS) {
    return { word: 'Delayed', line: 'The server is up, but no ball has been bowled for a while.' };
  }
  return {
    word: 'All good',
    line: `The last ball was bowled ${(lastBallAgoMs / 1000).toFixed(1)} s ago.`,
  };
}

/** The numbers behind the promise that every ball arrives within a second. */
export function StatusBoard({ first }: { first: ServerStatus | null }) {
  const { data: status, failed } = useLatest(() => getStatus(), 2_000, first);
  const { word, line } = stateOf(status, failed);
  return (
    <div className="world" style={worldOf('HAW', 'PAN')}>
      <Ground />
      {/* a full screen tall, so numbers that arrive late never push the footer around */}
      <main className="wrap min-h-svh">
        <div className="flex min-h-14 items-center justify-between lg:min-h-18">
          <Brand />
          <Menu />
        </div>
        <h1 className="mt-6 text-center text-lg font-bold lg:mt-4 lg:text-xl">Server status</h1>
        <div role="status" className="text-center">
          <p className="mt-3 score text-[min(7rem,22vw)] lg:text-[11rem]">{word}</p>
          <p className="mt-8 text-lg tabular-nums lg:mt-12 lg:text-xl">{line}</p>
        </div>
        {status && <Numbers status={status} />}
      </main>
      <Footer />
    </div>
  );
}

function Numbers({ status }: { status: ServerStatus }) {
  const { ws, latency, db, sim, ai, chat } = status;
  const spent = Math.round(latency.tickToSendMs.p95 ?? 0);
  return (
    <div className="mt-10 grid gap-4 lg:grid-cols-12">
      <section
        aria-labelledby="second"
        className="photo rounded-2xl p-6 max-lg:[--at:62%] lg:col-span-7 lg:p-9"
        data-kind="six"
      >
        <h2 id="second" className="title text-2xl lg:text-3xl">
          What we do with one second
        </h2>
        <p className="mt-6 score text-8xl text-accent lg:text-9xl">{spent} ms</p>
        <p className="mt-5 max-w-[38ch] text-lg">
          A ball has 1000 ms to reach every fan. This is how much the server uses, for 95 of every
          100 balls. The rest is left for the network.
        </p>
      </section>
      <section aria-labelledby="fans" className="panel-box p-6 lg:col-span-5 lg:p-9">
        <h2 id="fans" className="title text-2xl lg:text-3xl">
          Watching now
        </h2>
        <p className="mt-6 score text-8xl lg:text-9xl">{count(ws.connected)}</p>
        <p className="mt-5 text-lg text-soft">
          The most at once was {ws.peak}. People whose connection dropped have been sent{' '}
          {plural(ws.replayBallsServed, 'missed ball')} again.
        </p>
      </section>

      <List title="Every ball">
        <Row label="Saving it, usually">{ms(db.insertMs.p50)}</Row>
        <Row label="Saving it, slowest 5%">{ms(db.insertMs.p95)}</Row>
        <Row label="Handing it to every fan">{ms(latency.broadcastLoopMs.p95)}</Row>
        <Row label="Balls bowled so far">{count(sim.lastSeq)}</Row>
      </List>
      <List title="AI">
        <Row label="Commentary by AI">{count(ai.commentary.llm)}</Row>
        <Row label="Commentary by our own phrases">{count(ai.commentary.template)}</Row>
        <Row label="Questions answered">{count(ai.ask.answered)}</Row>
        <Row label="Questions it would not answer">{count(ai.ask.refused)}</Row>
        <Row label="AI lines thrown away for a wrong fact">
          {count(ai.commentary.rejected + ai.ask.rejected)}
        </Row>
        {ai.providers.map(({ name, calls, rateLimited, latencyMs }) => (
          <Row key={name} label={`Calls to ${name}`}>
            {count(calls)}
            {calls > 0 && `, usually ${ms(latencyMs.p50)}`}
            {rateLimited > 0 && `, ${count(rateLimited)} over the limit`}
          </Row>
        ))}
      </List>
      <List title="Chat and trouble">
        <Row label="Messages sent">{count(chat.messages)}</Row>
        <Row label="Messages blocked">{count(ai.moderation.blocked)}</Row>
        <Row label="Sent too fast">{count(chat.rateLimited)}</Row>
        <Row label="Balls that failed to save">{count(db.persistFailures)}</Row>
        <Row label="Fans too slow to keep up">{count(ws.slowConsumerCloses)}</Row>
      </List>
      <List title="The server">
        <Row label="Up for">{duration(status.uptimeS * 1000)}</Row>
        <Row label="Where it runs">{status.region}</Row>
        <Row label="Memory">{status.memoryMb} MB</Row>
        <Row label="Version">{status.commit}</Row>
        <Row label="Node">{status.nodeVersion}</Row>
      </List>
    </div>
  );
}

const ms = (value: number | null) => (value === null ? 'No data yet' : `${value.toFixed(1)} ms`);
const count = (value: number) => value.toLocaleString('en-IN');

const List = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="panel-box p-5 lg:col-span-6 lg:p-7">
    <h2 className="mb-2 text-xl font-bold">{title}</h2>
    <dl>{children}</dl>
  </section>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="text-soft">{label}</dt>
    <dd className="font-bold tabular-nums">{children}</dd>
  </div>
);
