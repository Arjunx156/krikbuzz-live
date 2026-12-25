'use client';

import { plural } from '@krikbuzz/shared';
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

/** What the connection is doing, and a detail when there is one. */
function words(
  connection: Connection,
  quiet: boolean,
  now: number,
  lastBallAt: number | null,
): [string, string?] {
  const { phase, missed, retryAt, latencyMs } = connection;
  switch (phase) {
    case 'connecting':
      return ['Connecting'];
    case 'live':
      if (quiet) return ['Waiting', 'for next ball'];
      return latencyMs === null ? ['Live'] : ['Live', `${latencyMs} ms`];
    case 'catching-up':
      return ['Catching up', plural(missed, 'ball')];
    case 'reconnecting': {
      const seconds = retryAt === null ? 0 : Math.ceil((retryAt - now) / 1000);
      return seconds > 0 ? ['Reconnecting', `in ${seconds} s`] : ['Reconnecting'];
    }
    case 'offline':
      if (lastBallAt === null) return ['Offline'];
      return ['Offline', `last ball ${duration(now - lastBallAt)} ago`];
    case 'missing':
      return ['No such match'];
  }
}

export function ConnectionButton() {
  const connection = useMatch((state) => state.connection);
  const lastBallAt = useMatch((state) => state.lastBallAt);
  const quiet = useQuiet();
  const { phase } = connection;
  const now = useNow(phase === 'reconnecting' || phase === 'offline' ? 500 : null);
  const live = phase === 'live' && !quiet;
  const [state, detail] = words(connection, quiet, now, lastBallAt);

  return (
    <Panel
      title="Connection"
      buttonClass="press inline-flex min-h-11 items-center gap-2.5 px-2 font-medium whitespace-nowrap tabular-nums"
      button={
        <>
          {/* steady while balls arrive on time; it only moves when something is wrong */}
          <span
            aria-hidden
            className={`size-2 rounded-full ${live ? 'bg-six' : 'wait bg-current'}`}
          />
          {/* one line, or two short ones on a phone */}
          <span className="flex text-left max-sm:flex-col max-sm:text-sm/4.5">
            {state}
            {detail && (
              <span className="max-sm:text-soft">
                <span aria-hidden className="mx-1.5 max-sm:hidden">
                  ·
                </span>
                {detail}
              </span>
            )}
          </span>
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
      <p className="mb-5 text-soft">
        This is how long each ball takes to get from our server to your screen. If you drop off,
        every ball you missed is sent when you come back, in order.
      </p>
      <dl className="grid">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-t border-line py-3"
          >
            <dt>{label}</dt>
            <dd className="num text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
