'use client';

import type { SimulateBody } from '@krikbuzz/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Brand } from '@/components/Brand';
import { Footer } from '@/components/Footer';
import { FitText } from '@/components/FitText';
import { Menu } from '@/components/Menu';
import { ApiError, getMatches, simulate, type Session } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Signal } from '@/lib/stage/poses';
import { coloursOf, worldOf } from '@/lib/teams';
import { useLatest } from '@/lib/useLatest';
import { usePageColour } from '@/lib/usePageColour';
import { SignalButton } from './SignalButton';

const EVENTS: { event: 'six' | 'four' | 'wicket' | 'wide'; call: Signal; label: string }[] = [
  { event: 'six', call: 'six', label: 'Six' },
  { event: 'four', call: 'four', label: 'Four' },
  { event: 'wicket', call: 'out', label: 'Wicket' },
  { event: 'wide', call: 'wide', label: 'Wide' },
];
const TONES = [
  'bg-pop text-on-pop',
  'bg-field text-on',
  'bg-away text-on-away',
  'bg-tint text-ink',
];

/** Only decides what to show. The server checks the role again on every single request. */
export function Controls() {
  const session = useSession((state) => state.session);
  if (session === undefined) return <div className="min-h-svh bg-field" />;
  if (session?.user.role === 'admin') return <Panel session={session} />;
  return (
    <main
      className="grid min-h-svh content-between bg-field p-4 pt-1 pb-12 text-on sm:px-6 sm:pb-16"
      style={worldOf('HAW', 'PAN')}
    >
      <Brand />
      <div className="max-w-3xl">
        <h1 className="sr-only">Match controls</h1>
        <FitText text="NO BALL" size={24} />
        <p className="mt-6 max-w-xl text-lg">
          {session
            ? 'Your account can watch, but only match admins can change what happens.'
            : 'These controls are for match admins. Log in with an admin account to use them.'}
        </p>
        <p className="mt-6">
          {session ? (
            <Link href="/match/demo" className="button">
              <span>Go to the match</span>
            </Link>
          ) : (
            <Link href="/login?next=/admin" className="button">
              <span>Log in</span>
            </Link>
          )}
        </p>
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
  const bowling = match ? (batting === match.teams.a ? match.teams.b : match.teams.a) : 'PAN';
  const team = coloursOf(batting);
  usePageColour(batting);
  const spare = [2, 3, 4, 5]
    .map((n) => `match-${n}`)
    .find((id) => !matches?.some((m) => m.id === id));

  return (
    <div className="min-h-svh bg-sheet text-ink" style={worldOf(batting, bowling)}>
      <main>
        <div className="bg-field px-4 pt-1 pb-8 text-on sm:px-6">
          <div className="flex items-center justify-between">
            <Brand />
            <Menu />
          </div>
          <h1 className="mt-6 heading text-3xl! sm:text-5xl!">You are the umpire</h1>
          <p className="mt-2 max-w-xl text-lg">
            {failed
              ? "Can't reach the server. Trying again."
              : 'Choose what the next ball does. Every fan sees it at the same moment.'}
          </p>
          {match && (
            <p className="mt-6 text-5xl big-narrow">
              {batting} {match.score.runs}/{match.score.wickets}
              <span className="ml-3 font-sans text-lg font-semibold">
                {match.score.overs} overs, ball {match.lastSeq.toLocaleString('en-IN')}
              </span>
            </p>
          )}
          {matches && matches.length > 1 && (
            <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Match to control">
              {matches.map(({ id }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === picked}
                  onClick={() => setPicked(id)}
                  className={`lean press min-h-11 px-4 font-semibold ${id === picked ? 'bg-on text-field' : 'bg-shade'}`}
                >
                  <span className="lean-back">{id}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4">
          {EVENTS.map(({ event, call, label }, i) => (
            <SignalButton
              key={event}
              call={call}
              label={label}
              team={team}
              tone={TONES[i]!}
              disabled={busy}
              onPress={() => void send({ action: 'inject', event })}
            />
          ))}
        </div>

        <div className="grid gap-10 px-4 py-10 sm:px-6 lg:grid-cols-2">
          <div className="grid content-start justify-items-start gap-8">
            <div className="w-full max-w-md">
              <label htmlFor="speed" className="heading">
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
                className="mt-3 h-11 w-full accent-ink"
              />
            </div>
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ action: paused ? 'resume' : 'pause' })}
                className="button button-quiet"
              >
                <span>{paused ? 'Resume play' : 'Pause play'}</span>
              </button>
              <p className="mt-3 text-[0.9375rem]">
                The demo match resumes by itself after 10 minutes.
              </p>
            </div>
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => (sure ? void send({ action: 'restart' }) : setSure(true))}
                className={`button ${sure ? '' : 'button-quiet'}`}
              >
                <span>{sure ? 'Yes, end it now' : 'Start a fresh match'}</span>
              </button>
              <p className="mt-3 text-[0.9375rem]">
                {sure
                  ? 'This ends the current match for everyone watching.'
                  : 'Ends this match early.'}
              </p>
            </div>
            {spare && (
              <div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send({ action: 'start' }, spare)}
                  className="button button-quiet"
                >
                  <span>Add another match</span>
                </button>
                <p className="mt-3 text-[0.9375rem]">
                  Runs next to the demo and shows on the home page.
                </p>
              </div>
            )}
          </div>

          <section aria-labelledby="reply-title">
            <h2 id="reply-title" className="heading">
              What the server said
            </h2>
            <pre
              role="status"
              className={`mt-4 overflow-x-auto p-4 font-mono text-[0.9375rem] ${reply && !reply.ok ? 'bg-pop text-on-pop' : 'bg-ink text-sheet'}`}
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
