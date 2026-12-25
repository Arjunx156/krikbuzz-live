'use client';

import type { SimulateBody } from '@krikbuzz/shared';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Brand } from '@/components/Brand';
import { Footer } from '@/components/Footer';
import { Ground } from '@/components/Ground';
import { Menu } from '@/components/Menu';
import { ApiError, getMatches, simulate, type Session } from '@/lib/api';
import { useSession } from '@/lib/session';
import { nameOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** What the next ball can be made to do. */
const EVENTS = [
  { event: 'six', label: 'Six', kind: 'six', ball: '6' },
  { event: 'four', label: 'Four', kind: 'four', ball: '4' },
  { event: 'wicket', label: 'Wicket', kind: 'wicket', ball: 'W' },
  { event: 'wide', label: 'Wide', kind: 'extra', ball: 'wd' },
] as const;

/** Only decides what to show. The server checks the role again on every single request. */
export function Controls() {
  const session = useSession((state) => state.session);
  if (session === undefined) return <div className="min-h-svh" />;
  if (session?.user.role === 'admin') return <Panel session={session} />;
  return (
    <main className="keep-shade on-grass relative isolate min-h-svh">
      <Ground />
      <div className="wrap flex min-h-15 items-center lg:min-h-18">
        <Brand />
      </div>
      <div className="wrap pt-[5svh] lg:pt-[18svh]">
        <h1 className="painted text-[min(6rem,23vw)] sm:text-[6rem] lg:text-[9rem]">Admins only</h1>
        <p className="mt-6 mb-6 max-w-[30ch] text-lg lg:text-xl">
          {session
            ? 'Your account can watch, but only match admins can change what happens.'
            : 'These controls are for match admins. Log in with an admin account to use them.'}
        </p>
        <Link href={session ? '/match/demo' : '/login?next=/admin'} className="button">
          {session ? 'Go to the match' : 'Log in'}
        </Link>
      </div>
    </main>
  );
}

function Panel({ session }: { session: Session }) {
  const { data: matches, failed } = useLatest(() => getMatches(), 2_000);
  const [picked, setPicked] = useState('demo');
  const [reply, setReply] = useState<{ ok: boolean; text: string } | null>(null);
  /** Where the slider is while it is being dragged. */
  const [dragged, setDragged] = useState<number | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const match = matches?.find((m) => m.id === picked) ?? matches?.[0];
  const ballMs = dragged ?? match?.ballMs ?? 2500;

  const send = async (action: SimulateBody, matchId = picked) => {
    setBusy(true);
    try {
      const answer = await simulate(matchId, action, session.token);
      setReply({ ok: true, text: JSON.stringify(answer, null, 2) });
      if (action.action === 'start') setPicked(matchId);
      if (action.action === 'remove') setPicked('demo');
    } catch (error) {
      const text = error instanceof ApiError ? `${error.status} ${error.message}` : 'Not sent.';
      setReply({ ok: false, text });
    }
    setBusy(false);
    setSure(false);
    setDragged(null);
  };

  const batting = match?.battingTeam ?? 'HAW';
  const spare = [2, 3, 4, 5]
    .map((n) => `match-${n}`)
    .find((id) => !matches?.some((m) => m.id === id));

  return (
    <>
      <div className="on-grass relative isolate [--sink:34cqw]">
        <Ground />
        <div className="wrap pb-36 lg:pb-20">
          <div className="flex min-h-15 items-center justify-between lg:min-h-18">
            <Brand />
            <Menu />
          </div>
          <h1 className="painted max-w-min pt-4 text-[min(5.75rem,20vw)] sm:text-[5.75rem] lg:text-[8rem]">
            Match controls
          </h1>
          <p className="mt-5 max-w-[30ch] text-lg sm:max-lg:max-w-[22ch] lg:mt-7 lg:text-xl">
            {failed
              ? "Can't reach the server. Trying again."
              : 'Choose what the next ball does. Every fan sees it at the same moment.'}
          </p>
        </div>
      </div>
      <main className="wrap">
        {matches && matches.length > 1 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Match to control">
            {matches.map(({ id }) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === picked}
                onClick={() => setPicked(id)}
                className={`press min-h-11 rounded-lg px-4 font-semibold ${id === picked ? 'bg-accent text-on-accent' : 'bg-tint'}`}
              >
                {id}
              </button>
            ))}
          </div>
        )}

        <ul className="mt-8 grid grid-cols-2 gap-3 lg:mt-12 lg:grid-cols-4">
          {EVENTS.map(({ event, label, kind, ball }) => (
            <li key={event}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ action: 'inject', event })}
                className="press flex min-h-20 w-full items-center gap-3 rounded-lg bg-tint px-4 title text-lg hover:bg-line lg:gap-4 lg:px-6 lg:text-2xl"
              >
                <span aria-hidden className="ball num size-12 text-2xl" data-kind={kind}>
                  {ball}
                </span>
                {label}
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-12 grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
          <section aria-labelledby="match-title" className="grid content-start gap-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 id="match-title" className="title text-2xl lg:text-3xl">
                The match
              </h2>
              {match && (
                <p className="text-soft tabular-nums">
                  {nameOf(batting)} {match.score.runs}/{match.score.wickets}, {match.score.overs}{' '}
                  overs
                </p>
              )}
            </div>
            <div className="max-w-md">
              <label htmlFor="speed" className="font-bold">
                {(ballMs / 1000).toFixed(2)} s between balls
              </label>
              <input
                id="speed"
                type="range"
                min={1000}
                max={3000}
                step={250}
                value={ballMs}
                onChange={(event) => setDragged(event.target.valueAsNumber)}
                onPointerUp={() => void send({ action: 'speed', ballMs })}
                onKeyUp={() => void send({ action: 'speed', ballMs })}
                className="mt-1 h-11 w-full accent-accent"
              />
              <p className="text-soft">Goes back to 2.50 s after five minutes.</p>
            </div>
            <Choice
              hint={
                match?.paused
                  ? 'No balls are being bowled.'
                  : 'Starts again by itself after a minute.'
              }
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ action: match?.paused ? 'resume' : 'pause' })}
                className="button button-quiet"
              >
                {match?.paused ? 'Resume play' : 'Pause play'}
              </button>
            </Choice>
            <Choice
              hint={
                sure
                  ? 'This ends the current match for everyone watching.'
                  : 'Ends this match early.'
              }
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => (sure ? void send({ action: 'restart' }) : setSure(true))}
                className={`button ${sure ? '' : 'button-quiet'}`}
              >
                {sure ? 'Yes, end it now' : 'Start a fresh match'}
              </button>
            </Choice>
            {picked !== 'demo' && (
              <Choice hint="Takes this match off the site, with its chat and its points.">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send({ action: 'remove' })}
                  className="button button-quiet"
                >
                  Remove {picked}
                </button>
              </Choice>
            )}
            {spare && (
              <Choice hint="Runs next to the demo and shows on the home page.">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send({ action: 'start' }, spare)}
                  className="button button-quiet"
                >
                  Add another match
                </button>
              </Choice>
            )}
          </section>

          <section aria-labelledby="reply-title" className="min-w-0">
            <h2 id="reply-title" className="title text-2xl lg:text-3xl">
              What the server said
            </h2>
            <pre
              role="status"
              className={`mt-5 overflow-x-auto rounded-lg bg-tint p-5 font-mono text-[0.9375rem] ${reply && !reply.ok ? 'text-out' : ''}`}
            >
              {reply?.text ?? 'Nothing sent yet.'}
            </pre>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}

const Choice = ({ hint, children }: { hint: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
    {children}
    <p className="text-soft">{hint}</p>
  </div>
);
