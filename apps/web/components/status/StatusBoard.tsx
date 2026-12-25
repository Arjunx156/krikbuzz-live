'use client';

import { plural } from '@krikbuzz/shared';
import type { ReactNode } from 'react';
import { Cloth, Light } from '@/components/Cloth';
import { Footer } from '@/components/Footer';
import { Menu } from '@/components/Menu';
import { Sewn } from '@/components/Sewn';
import { TopBar } from '@/components/TopBar';
import { getStatus, type ServerStatus } from '@/lib/api';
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
    <>
      {/* a full screen tall, so numbers that arrive late never push the footer around */}
      <main className="min-h-svh pb-16">
        <header className="on-cloth hero lg:min-h-[28rem]">
          <TopBar>
            <div className="ml-auto">
              <Menu />
            </div>
          </TopBar>
          <Cloth team="HAW" />
          <div className="hero-words wrap pt-2 pb-10 lg:pb-14">
            <h1 className="title text-[1.375rem] lg:text-4xl">Server status</h1>
            <div role="status" className="words">
              <p className="sr-only">{word}</p>
              <Sewn text={word} className="mt-5 text-[min(15rem,100cqw/3.8)] lg:mt-8" />
              <p className="mt-6 max-w-[34ch] text-lg tabular-nums lg:mt-8 lg:text-2xl">{line}</p>
            </div>
          </div>
          <Light />
        </header>
        {status && <Numbers status={status} />}
      </main>
      <Footer />
    </>
  );
}

function Numbers({ status }: { status: ServerStatus }) {
  const { ws, latency, db, sim, ai, chat } = status;
  const spent = Math.round(latency.tickToSendMs.p95 ?? 0);
  return (
    <div className="wrap mt-10 grid gap-x-20 gap-y-14 lg:mt-16 lg:grid-cols-2">
      <section aria-labelledby="second" className="lg:col-span-2">
        <h2 id="second" className="title text-2xl lg:text-3xl">
          Server time per ball
        </h2>
        <p className="mt-4 num text-8xl lg:text-[9rem]">{spent} ms</p>
        <Tape ms={spent} />
        <p className="mt-5 max-w-[62ch] text-soft">
          A ball has 1000 ms to reach every fan. 95 of every 100 leave the server within this time,
          and the rest is left for the network.
        </p>
      </section>
      <section aria-labelledby="fans">
        <h2 id="fans" className="title text-2xl lg:text-3xl">
          Watching now
        </h2>
        <p className="mt-4 num text-8xl lg:text-[9rem]">{count(ws.connected)}</p>
        <p className="mt-4 max-w-[48ch] text-soft">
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
        {ai.providers.map(({ model, calls, rateLimited, latencyMs }) => (
          <Row key={model} label={`Calls to ${model.replace('openai/', '')}`}>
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

/** The second that a ball has, as a tailor's tape. A pin shows where the server was done with it. */
const Tape = ({ ms }: { ms: number }) => (
  <div aria-hidden className="tape">
    <svg viewBox="0 0 1000 10" preserveAspectRatio="none">
      <rect width={ms} height="10" />
      <path d={MARKS} />
    </svg>
    {HUNDREDS.map((at) => (
      <span key={at} style={{ left: `${at / 10}%` }}>
        {at}
      </span>
    ))}
    <i style={{ left: `${Math.min(ms, 1000) / 10}%` }} />
  </div>
);

const HUNDREDS = Array.from({ length: 9 }, (_, i) => (i + 1) * 100);

/** A line every 10 ms, a longer one every 50 and the longest every 100. */
const MARKS = Array.from({ length: 99 }, (_, i) => i + 1)
  .map((n) => `M${n * 10} 0v${n % 10 === 0 ? 4.4 : n % 5 === 0 ? 3.2 : 1.9}`)
  .join('');

const ms = (value: number | null) => (value === null ? 'No data yet' : `${value.toFixed(1)} ms`);
const count = (value: number) => value.toLocaleString('en-IN');

const List = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <h2 className="mb-3 title text-2xl">{title}</h2>
    <dl>{children}</dl>
  </section>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-t border-line py-2.5">
    <dt className="text-soft">{label}</dt>
    <dd className="font-bold tabular-nums">{children}</dd>
  </div>
);
