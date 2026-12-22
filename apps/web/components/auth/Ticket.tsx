'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { Brand } from '@/components/Brand';
import { FitText } from '@/components/FitText';
import { LazyPortrait } from '@/components/LazyPortrait';
import { ApiError, login, signup } from '@/lib/api';
import { REPO_URL } from '@/lib/config';
import { useStill } from '@/lib/prefs';
import { safeNext, useSession } from '@/lib/session';
import { worldOf } from '@/lib/teams';
import { usePageColour } from '@/lib/usePageColour';
import { Field } from './Field';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string>>;
const TEAR_MS = 460;

/** The same rules the server has, checked early so people do not wait to hear about a typo. */
function problems(values: Record<'name' | 'email' | 'password', string>, isNew: boolean): Errors {
  const errors: Errors = {};
  if (isNew && !values.name.trim()) errors.name = 'Type the name other fans will see.';
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) {
    errors.email = 'That does not look like an email address.';
  }
  if (!values.password) errors.password = 'Type your password.';
  else if (isNew && values.password.length < 8) errors.password = 'Use at least 8 characters.';
  return errors;
}

function explain(error: unknown): Errors {
  if (!(error instanceof ApiError)) return { form: 'Something broke on our side. Try again.' };
  if (error.code === 'email_taken') return { email: 'This email already has an account.' };
  if (error.field === 'email' || error.field === 'password' || error.field === 'name') {
    return { [error.field]: error.message };
  }
  return { form: error.message };
}

/**
 * Logging in is a match ticket. The stub prints your name as you type it, and tears off when the
 * server lets you in.
 */
export function Ticket({ isNew, next }: { isNew: boolean; next?: string }) {
  const router = useRouter();
  const still = useStill();
  const { session, logIn, logOut } = useSession();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [phase, setPhase] = useState<'open' | 'sending' | 'torn'>('open');
  usePageColour('SUM');
  const goingTo = safeNext(next);
  const query = next ? `?next=${encodeURIComponent(goingTo)}` : '';

  const show = (found: Errors) => {
    setErrors(found);
    const field = (['name', 'email', 'password'] as const).find((key) => found[key]);
    if (field) form.current?.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = data.get(key);
      return typeof value === 'string' ? value : '';
    };
    const values = { name: text('name'), email: text('email'), password: text('password') };
    const found = problems(values, isNew);
    show(found);
    if (Object.keys(found).length > 0) return;

    setPhase('sending');
    try {
      const granted = isNew ? await signup(values) : await login(values);
      setPhase('torn');
      setTimeout(
        () => {
          logIn(granted);
          router.push(goingTo, { transitionTypes: ['nav-forward'] });
        },
        still ? 0 : TEAR_MS,
      );
    } catch (error) {
      setPhase('open');
      show(explain(error));
    }
  };

  const loggedIn = session && phase === 'open';
  const printed = loggedIn ? session.user.name : isNew ? name.trim() || 'Your name' : 'Log in';

  return (
    <main className="ticket bg-shade" style={worldOf('SUM', 'DEL')} data-torn={phase === 'torn'}>
      <div data-team="SUM" className="ticket-stub weave bg-field text-on">
        <Brand />
        <h1 className="sr-only">{isNew ? 'Sign up' : 'Log in'}</h1>
        <div className="ticket-player">
          <LazyPortrait
            role="batter"
            team="SUM"
            name="fan"
            pose="walking out"
            from={0}
            to={1.98}
            sideOn
            className="absolute inset-0 size-full"
          />
        </div>
        <Printed text={printed} />
      </div>
      <div className="ticket-form bg-sheet text-ink">
        {loggedIn ? (
          <div className="grid max-w-md justify-items-start gap-6">
            <p className="text-lg">You are already logged in as {session.user.email}.</p>
            <Link href={goingTo} transitionTypes={['nav-forward']} className="button">
              <span>Go to the match</span>
            </Link>
            <button
              type="button"
              onClick={logOut}
              className="min-h-11 underline underline-offset-4"
            >
              Log out
            </button>
          </div>
        ) : (
          <form
            ref={form}
            noValidate
            onSubmit={(event) => void submit(event)}
            className="grid max-w-md gap-5"
          >
            {isNew && (
              <Field
                name="name"
                label="Name"
                autoComplete="name"
                maxLength={60}
                error={errors.name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
            <Field
              name="email"
              type="email"
              label="Email"
              autoComplete="email"
              error={errors.email}
            />
            <Field
              name="password"
              type="password"
              label="Password"
              hint={isNew ? 'At least 8 characters.' : undefined}
              autoComplete={isNew ? 'new-password' : 'current-password'}
              maxLength={72}
              error={errors.password}
            />
            <p role="alert" className="font-semibold text-pop empty:hidden">
              {errors.form}
            </p>
            <button type="submit" disabled={phase !== 'open'} className="button mt-1 w-full">
              <span>{isNew ? 'Create account' : 'Log in'}</span>
            </button>
            <p>
              {isNew ? 'Been here before? ' : 'New here? '}
              <Link
                href={`${isNew ? '/login' : '/signup'}${query}`}
                className="font-semibold underline underline-offset-4"
              >
                {isNew ? 'Log in' : 'Sign up'}
              </Link>
            </p>
            <p className="text-[0.9375rem]">
              You can watch without an account.{' '}
              {!isNew && (
                <>
                  Judges, the test logins are in{' '}
                  <a href={`${REPO_URL}#test-logins`} className="underline underline-offset-4">
                    the README
                  </a>
                  .
                </>
              )}
            </p>
          </form>
        )}
      </div>
    </main>
  );
}

/** One word to a line, each stretched to the same width. */
function Printed({ text }: { text: string }) {
  // splitting other scripts into letters would break them, so they are set as ordinary text
  if (!/^[a-z0-9 .'-]+$/i.test(text)) {
    return <p className="text-6xl leading-tight font-bold break-words">{text}</p>;
  }
  const lines = text.toUpperCase().split(/\s+/).slice(0, 3);
  return (
    <div aria-hidden className="grid gap-3">
      {lines.map((line, i) => (
        <FitText key={i} text={line} size={34} />
      ))}
    </div>
  );
}
