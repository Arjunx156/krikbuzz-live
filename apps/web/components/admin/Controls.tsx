'use client';

import type { SimulateBody } from '@krikbuzz/shared';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Brand } from '@/components/Brand';
import { Footer } from '@/components/Footer';
import { Menu } from '@/components/Menu';
import { ApiError, getMatches, simulate, type Session } from '@/lib/api';
import { useSession } from '@/lib/session';
import { nameOf, worldOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';

/** What the next ball can be made to do. */
const EVENTS = [
  { event: 'six', label: 'Six' },
  { event: 'four', label: 'Four' },
  { event: 'wicket', label: 'Wicket' },
  { event: 'wide', label: 'Wide' },
] as const;

/** Only decides what to show. The server checks the role again on every single request. */
export function Controls() {
  const session = useSession((state) => state.session);
  if (session === undefined) return <div className="min-h-svh" />;
  if (session?.user.role === 'admin') return <Panel session={session} />;
  return (
    <main className="wrap grid min-h-svh grid-rows-[auto_1fr] items-center pb-16">
      <div className="flex min-h-14 items-center">
        <Brand />
      </div>
      <div>
        <h1 className="title text-5xl lg:text-7xl">Admins only</h1>
        <p className="mt-5 mb-7 max-w-[46ch] text-lg text-soft">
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
  const [paused, setPaused] = useState(false);
  const [ballMs, setBallMs] = useState(2500);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const match = matches?.find((m) => m.id === picked) ?? matches?.[0];

  const send = async (action: SimulateBody, matchId = picked) => {
    setBusy(true);
    try {
      const answer = await simulate(matchId, action, session.token);
      setPaused(answer.state.paused);
      setBallMs(answer.state.ballMs);
      setReply({ ok: true, text: JSON.stringify(answer, null, 2) });
      if (action.action === 'start') setPicked(matchId);
    } catch (error) {
      const text = error instanceof ApiError ? `${error.status} ${error.message}` : 'Not sent.';
      setReply({ ok: false, text });
    }
    setBusy(false);
    setSure(false);
  };

  const batting = match?.battingTeam ?? 'HAW';
  const spare = [2, 3, 4, 5]
    .map((n) => `match-${n}`)
    .find((id) => !matches?.some((m) => m.id === id));

  return (
    <div style={worldOf(batting)}>
      <main className="wrap">
        <div className="flex min-h-14 items-center justify-between lg:min-h-18">
          <Brand />
          <Menu />
        </div>
        <h1 className="mt-8 title text-4xl lg:text-6xl">Match controls</h1>
        <p className="mt-3 max-w-[60ch] text-lg text-soft">
          {failed
            ? "Can't reach the server. Trying again."
            : 'Choose what the next ball does. Every fan sees it at the same moment.'}
        </p>
        {matches && matches.length > 1 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Match to control">
            {matches.map(({ id }) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === picked}
                onClick={() => setPicked(id)}
                className={`press min-h-11 rounded-xl px-4 font-semibold ${id === picked ? 'bg-text text-page' : 'bg-raised'}`}
              >
                {id}
              </button>
            ))}
          </div>
        )}

        <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {EVENTS.map(({ event, label }) => (
            <li key={event}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ action: 'inject', event })}
                className="press min-h-24 w-full panel-box title text-2xl"
              >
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
                onChange={(event) => setBallMs(event.target.valueAsNumber)}
                onPointerUp={() => void send({ action: 'speed', ballMs })}
                onKeyUp={() => void send({ action: 'speed', ballMs })}
                className="mt-1 h-11 w-full accent-text"
              />
            </div>
            <Choice hint="The demo match resumes by itself after 10 minutes.">
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ action: paused ? 'resume' : 'pause' })}
                className="button button-quiet"
              >
                {paused ? 'Resume play' : 'Pause play'}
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
              className={`mt-5 overflow-x-auto rounded-xl p-5 font-mono text-[0.9375rem] ${reply && !reply.ok ? 'bg-panel text-out' : 'bg-panel'}`}
            >
              {reply?.text ?? 'Nothing sent yet.'}
            </pre>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}

const Choice = ({ hint, children }: { hint: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
    {children}
    <p className="text-soft">{hint}</p>
  </div>
);
