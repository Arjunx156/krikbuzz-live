'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { Brand } from '@/components/Brand';
import { Ground } from '@/components/Ground';
import { ApiError, login, signup } from '@/lib/api';
import { REPO_URL } from '@/lib/config';
import { whoIsPlaying } from '@/lib/play';
import { safeNext, useSession } from '@/lib/session';
import { Field } from './Field';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'form', string>>;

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
  if (error.code === 'bad_name') return { name: 'Pick a different name.' };
  if (error.field === 'email' || error.field === 'password' || error.field === 'name') {
    return { [error.field]: error.message };
  }
  return { form: error.message };
}

/** Logging in and signing up are the same form, with one more field for new people. */
export function Account({ isNew, next }: { isNew: boolean; next?: string }) {
  const router = useRouter();
  const { session, logIn, logOut } = useSession();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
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

    await enter(async () => logIn(isNew ? await signup(values) : await login(values)));
  };

  /** Whichever way somebody gets in, they go back to where they were. */
  const enter = async (getIn: () => Promise<unknown>) => {
    setSending(true);
    try {
      await getIn();
      router.push(goingTo);
    } catch (error) {
      setSending(false);
      show(explain(error));
    }
  };

  // while the next page loads the form stays put, instead of jumping to "already logged in"
  const loggedIn = session && !sending;

  return (
    <main className="grid min-h-svh content-start lg:grid-cols-[1.35fr_1fr] lg:content-stretch">
      <div className="keep-shade on-grass relative isolate [--sink:58cqw]">
        <Ground />
        <div className="px-(--gutter) pb-7 lg:pb-14">
          <div className="flex min-h-15 items-center lg:min-h-18">
            <Brand />
          </div>
          <h1 className="painted pt-3 text-[5.75rem] lg:pt-[14svh] lg:text-[min(11rem,13vw)]">
            {isNew ? 'Sign up' : 'Log in'}
          </h1>
        </div>
      </div>
      <div className="px-(--gutter) pt-8 pb-12 lg:self-center lg:pl-16">
        {loggedIn ? (
          <div className="grid max-w-md justify-items-start gap-6">
            <p className="text-lg">You are already logged in as {session.user.email}.</p>
            <Link href={goingTo} className="button">
              Go to the match
            </Link>
            <button type="button" onClick={logOut} className="link min-h-11">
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
            <p role="alert" className="font-semibold text-out empty:hidden">
              {errors.form}
            </p>
            <button type="submit" disabled={sending} className="button mt-1 w-full">
              {isNew ? 'Create account' : 'Log in'}
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() => void enter(whoIsPlaying)}
              className="button button-quiet w-full"
            >
              Play as a guest
            </button>
            <p>
              {isNew ? 'Been here before? ' : 'New here? '}
              <Link href={`${isNew ? '/login' : '/signup'}${query}`} className="link font-semibold">
                {isNew ? 'Log in' : 'Sign up'}
              </Link>
            </p>
            <p className="text-soft">
              You can watch without an account.{' '}
              {!isNew && (
                <>
                  Judges, the test logins are in{' '}
                  <a href={`${REPO_URL}#test-logins`} className="link">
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
