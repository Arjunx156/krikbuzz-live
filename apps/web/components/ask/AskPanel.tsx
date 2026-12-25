'use client';

import { Fragment, useState, type FormEvent } from 'react';
import { LoginButton } from '@/components/LoginButton';
import { ApiError, ask, type Answer } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What happened last over?',
  'Who is the best bowler?',
  'How many sixes?',
];

/** Questions about this match, answered from its stored balls and nothing else. */
export function AskPanel() {
  const matchId = useMatchId();
  const session = useSession((state) => state.session);
  const offline = useMatch((state) => state.connection.phase === 'offline');
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = asked !== null && answer === null && problem === null;

  const send = async (text: string) => {
    if (!session || !text.trim() || busy) return;
    setAsked(text);
    setAnswer(null);
    setProblem(null);
    try {
      setAnswer(await ask(matchId, text, session.token));
      setQuestion('');
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "Couldn't get an answer. Try again.");
    }
  };

  return (
    <section aria-labelledby="ask-title" className="max-lg:pt-6">
      <h2 id="ask-title" className="title text-[1.75rem] lg:text-4xl">
        Ask the match
      </h2>
      <div className="mt-4 border-t border-line pt-4">
        <div role="status" className="empty:hidden">
          {asked && (
            <div className="mb-5">
              <p className="font-semibold text-soft">{asked}</p>
              {busy && <p className="wait mt-1 text-xl font-semibold">Checking the scorecard</p>}
              {answer && (
                <p className="arrive mt-1 text-2xl leading-snug font-bold text-balance">
                  {answer.answer}
                </p>
              )}
              {problem && <p className="mt-1 font-semibold text-out">{problem}</p>}
              {answer && <Working answer={answer} />}
            </div>
          )}
        </div>
        {!asked && <p className="mb-4 text-soft">Answers come only from the live scorecard.</p>}
        {session === null ? (
          <LoginButton to="ask" quiet />
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              void send(question);
            }}
          >
            <input
              aria-label="Your question"
              placeholder={offline ? 'Ask needs a connection' : 'Ask about this match'}
              autoComplete="off"
              enterKeyHint="go"
              maxLength={300}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              disabled={offline}
              className="field min-w-0 flex-1"
            />
            <button type="submit" disabled={busy || offline} className="button">
              Ask
            </button>
          </form>
        )}
        <ul className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.filter((text) => text !== asked).map((text) => (
            <li key={text}>
              <button
                type="button"
                disabled={offline || busy || !session}
                onClick={() => void send(text)}
                className="press min-h-11 rounded-lg bg-tint px-3.5 text-left hover:bg-line"
              >
                {text}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** What was looked up to answer, so nobody has to take the answer on trust. */
function Working({ answer: { sources, asOf } }: { answer: Answer }) {
  if (sources.length === 0) return null;
  return (
    <details className="mt-3">
      <summary className="link flex min-h-11 cursor-pointer items-center">
        Show your working
      </summary>
      <ul className="mt-1 grid">
        {sources.map(({ tool, result }, i) => (
          <li key={i} className="border-t border-line py-3 text-[0.9375rem]">
            <p className="font-semibold">{words(tool.replace(/^get_/, ''))}</p>
            <Facts of={result} />
          </li>
        ))}
      </ul>
      {asOf && <p className="mt-2 text-sm text-soft">As of ball {asOf}</p>}
    </details>
  );
}

/** Whatever a lookup returned: a list of players, or one set of named facts. */
function Facts({ of: result }: { of: unknown }) {
  if (Array.isArray(result)) {
    return (
      <ul className="mt-1 grid gap-1 text-soft">
        {result.map((row, i) => (
          <li key={i}>{inline(row)}</li>
        ))}
      </ul>
    );
  }
  const facts = Object.entries(result as object).filter(([, value]) => inline(value) !== '');
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
      {facts.map(([name, value]) => (
        <Fragment key={name}>
          <dt className="text-soft">{words(name)}</dt>
          <dd className="min-w-0 text-right tabular-nums">{inline(value)}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** "strikeRate" and "top_scorer" to "Strike rate" and "Top scorer". */
function words(name: string): string {
  const spaced = name.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1');
  return spaced[0]!.toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Any value on one line, with a name in front of each number: "Ravi Menon, runs 48, balls 31". */
function inline(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return `${value}`;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) return value.map(inline).join(', ');
  return Object.entries(value ?? {})
    .map(([name, part]) =>
      typeof part === 'number' ? `${words(name).toLowerCase()} ${part}` : inline(part),
    )
    .filter(Boolean)
    .join(', ');
}
