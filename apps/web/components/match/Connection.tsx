'use client';

import { useEffect, useState } from 'react';
import { Panel } from '@/components/Panel';
import { useMatch } from '@/lib/match';
import type { Connection } from '@/lib/store';
import { duration, useNow } from '@/lib/time';

const QUIET_MS = 6_000;

/** True when the connection is fine but no ball has come for a while, such as a paused match. */
function useQuiet(): boolean {
  const lastSeq = useMatch((state) => state.lastSeq);
  const [quietSince, setQuietSince] = useState(-1);
  useEffect(() => {
    const timer = setTimeout(() => setQuietSince(lastSeq), QUIET_MS);
    return () => clearTimeout(timer);
  }, [lastSeq]);
  return quietSince === lastSeq;
}

function words(connection: Connection, quiet: boolean, now: number, lastBallAt: number | null) {
  const { phase, missed, retryAt, latencyMs } = connection;
  switch (phase) {
    case 'connecting':
      return 'Connecting';
    case 'live':
      if (quiet) return 'Waiting for next ball';
      return latencyMs === null ? 'Live' : `Live · ${latencyMs} ms`;
    case 'catching-up':
      return `Catching up · ${missed} ball${missed === 1 ? '' : 's'}`;
    case 'reconnecting': {
      const seconds = retryAt === null ? 0 : Math.ceil((retryAt - now) / 1000);
      return seconds > 0 ? `Reconnecting in ${seconds} s` : 'Reconnecting';
    }
    case 'offline':
      if (lastBallAt === null) return 'Offline';
      return `Offline · last ball ${duration(now - lastBallAt)} ago`;
    case 'missing':
      return 'No such match';
  }
}

export function ConnectionButton() {
  const connection = useMatch((state) => state.connection);
  const lastSeq = useMatch((state) => state.lastSeq);
  const lastBallAt = useMatch((state) => state.lastBallAt);
  const quiet = useQuiet();
  const { phase } = connection;
  const now = useNow(phase === 'reconnecting' || phase === 'offline' ? 500 : null);
  const live = phase === 'live' && !quiet;

  return (
    <Panel
      title="Connection"
      buttonClass="press inline-flex min-h-11 items-center gap-2.5 px-2 text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums"
      button={
        <>
          {/* the ball itself is the live light: it pings once for every delivery that arrives */}
          <span aria-hidden className="relative size-2.5">
            <span
              className={`absolute inset-0 rounded-full ${live ? 'bg-pop' : 'wait bg-current'}`}
            />
            {live && (
              <span key={lastSeq} className="ping-once absolute inset-0 rounded-full bg-pop" />
            )}
          </span>
          {words(connection, quiet, now, lastBallAt)}
        </>
      }
    >
      <Details />
    </Panel>
  );
}

function Details() {
  const { latencyMs, slowestMs } = useMatch((state) => state.connection);
  const lastSeq = useMatch((state) => state.lastSeq);
  const viewers = useMatch((state) => state.viewers);
  const ms = (value: number | null) => (value === null ? 'Measuring' : `${value} ms`);
  const rows = [
    ['Typical delivery', ms(latencyMs)],
    ['Slowest of the last 20', ms(slowestMs)],
    ['Last ball received', lastSeq.toLocaleString('en-IN')],
    ['Fans watching now', viewers === null ? 'Counting' : viewers.toLocaleString('en-IN')],
  ];
  return (
    <>
      <p className="mb-5">
        This is how long each ball takes to get from our server to your screen. If you drop off,
        every ball you missed is sent when you come back, in order.
      </p>
      <dl className="grid gap-2">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 bg-tint px-4 py-2.5"
          >
            <dt>{label}</dt>
            <dd className="text-2xl big-narrow">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5">
        Every lit dot in the crowd is one of those fans. When you leave, yours goes out.
      </p>
    </>
  );
}
