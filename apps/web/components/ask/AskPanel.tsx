'use client';

import { MicrophoneIcon } from '@phosphor-icons/react/dist/csr/Microphone';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ApiError, ask, type Answer } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { whoIsPlaying } from '@/lib/play';
import { questionsFor } from '@/lib/questions';
import { speak, useVoice } from '@/lib/voice';
import { Working } from './Working';

/** A question and what came back. While we wait for that it has neither. */
interface Exchange {
  question: string;
  answer?: Answer;
  problem?: string;
}

/** Questions about this match, answered from its stored balls and nothing else. */
export function AskPanel() {
  const matchId = useMatchId();
  const offline = useMatch((state) => state.connection.phase === 'offline');
  const questions = useMatch(useShallow(questionsFor));
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [typed, setTyped] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const newest = exchanges.at(-1);
  const busy = newest !== undefined && !newest.answer && !newest.problem;

  const send = async (question: string, aloud = false) => {
    if (!question.trim() || busy) return;
    const show = (exchange: Exchange) => setExchanges([...exchanges, exchange]);
    show({ question });
    setTyped('');
    try {
      const { token } = await whoIsPlaying();
      const answer = await ask(matchId, question, token);
      show({ question, answer });
      // a question that was asked out loud is answered out loud
      if (aloud) speak(answer.answer);
    } catch (error) {
      const problem = error instanceof ApiError ? error.message : 'Not sent. Try again.';
      show({ question, problem });
      setTyped(question);
    }
  };
  const voice = useVoice((question) => void send(question, true));
  const listening = voice.words !== null;

  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [exchanges]);

  return (
    <section aria-labelledby="ask-title" className="tool">
      <h2 id="ask-title" className="title text-2xl max-lg:sr-only">
        Ask the match
      </h2>
      <div className="chat lg:mt-3">
        <div
          ref={list}
          tabIndex={0}
          role="log"
          aria-label="Questions and answers"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 lg:pt-0"
        >
          <p className="text-soft">Answers come only from the live scorecard.</p>
          {!newest && (
            <ul className="mt-3 grid gap-2">
              {questions.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    disabled={offline || listening}
                    onClick={() => void send(question)}
                    className="press min-h-13 w-full rounded-lg bg-tint px-4 text-left font-semibold hover:bg-line disabled:opacity-60"
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ol className="grid gap-6 pt-5 empty:hidden">
            {exchanges.map(({ question, answer, problem }, i) => (
              <li key={i}>
                <p className="text-soft">{question}</p>
                {!answer && !problem && <Waiting />}
                {answer && (
                  <p className="arrive mt-1 text-xl leading-snug font-bold text-pretty">
                    {answer.answer}
                  </p>
                )}
                {problem && <p className="mt-1 font-semibold text-out">{problem}</p>}
                {answer && <Working answer={answer} />}
              </li>
            ))}
          </ol>
        </div>
        {newest && (
          <ul aria-label="More questions" className="flex gap-2 overflow-x-auto py-2">
            {questions
              .filter((question) => question !== newest.question)
              .map((question) => (
                <li key={question} className="flex-none">
                  <button
                    type="button"
                    disabled={offline || busy || listening}
                    onClick={() => void send(question)}
                    className="press min-h-11 rounded-lg bg-tint px-3.5 hover:bg-line disabled:opacity-60"
                  >
                    {question}
                  </button>
                </li>
              ))}
          </ul>
        )}
        <form
          className="border-t border-line py-3 lg:pb-0"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void send(typed);
          }}
        >
          <p role="status" className="px-1 pb-2 font-semibold text-out empty:hidden">
            {offline ? 'Ask needs a connection.' : voice.problem}
          </p>
          <div className="flex gap-2">
            <input
              aria-label="Your question"
              placeholder={listening ? 'Listening' : 'Type a question'}
              autoComplete="off"
              enterKeyHint="go"
              maxLength={300}
              value={voice.words ?? typed}
              onChange={(event) => setTyped(event.target.value)}
              readOnly={listening}
              disabled={offline}
              className="field min-w-0 flex-1"
            />
            {voice.canListen && (
              <button
                type="button"
                aria-label={listening ? 'Stop listening' : 'Ask out loud'}
                disabled={busy || offline}
                onClick={voice.listen}
                className={`button px-3.5! ${listening ? '' : 'button-quiet'}`}
              >
                <MicrophoneIcon size={22} weight={listening ? 'fill' : 'bold'} aria-hidden />
              </button>
            )}
            <button type="submit" disabled={busy || offline || listening} className="button">
              Ask
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

const LONG_MS = 3_500;

/** Most answers are there at once. One that needs a model can take a few seconds. */
function Waiting() {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="wait mt-1 text-xl font-semibold">
      {long ? 'Still checking, this one takes longer' : 'Checking the scorecard'}
    </p>
  );
}
