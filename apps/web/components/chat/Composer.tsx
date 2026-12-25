'use client';

import { MAX_CHAT_LENGTH } from '@krikbuzz/shared';
import { PaperPlaneRightIcon } from '@phosphor-icons/react/dist/csr/PaperPlaneRight';
import { useState, type FormEvent } from 'react';
import { LoginButton } from '@/components/LoginButton';
import { ApiError, sendChat } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';
import { useNow } from '@/lib/time';

const SHOW_COUNT_FROM = 240;

/** The box at the bottom of the chat. What it says when it can't send comes from the server. */
export function Composer({ offline }: { offline: boolean }) {
  const matchId = useMatchId();
  const session = useSession((state) => state.session);
  const addChat = useMatch((state) => state.addChat);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [waitUntil, setWaitUntil] = useState(0);
  const now = useNow(waitUntil > 0 ? 250 : null);
  const waitS = Math.ceil((waitUntil - now) / 1000);
  const waiting = waitS > 0;

  if (session === undefined) return <div className="h-18" />;
  if (session === null) {
    return (
      <div className="border-t border-line py-3">
        <LoginButton to="chat" quiet />
      </div>
    );
  }

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || waiting) return;
    setSending(true);
    setProblem(null);
    try {
      addChat([await sendChat(matchId, text, session.token)]);
      setText('');
    } catch (error) {
      if (!(error instanceof ApiError)) setProblem('Not sent. Try again.');
      else if (error.retryAfterMs) setWaitUntil(Date.now() + error.retryAfterMs);
      else setProblem(error.message);
    }
    setSending(false);
  };

  const note = offline
    ? "You're offline"
    : waiting
      ? `Slow down. You can send again in ${waitS} s`
      : problem;
  return (
    <form onSubmit={(event) => void send(event)} className="border-t border-line py-3">
      <p role="status" className="px-1 pb-2 font-semibold text-out empty:hidden">
        {note}
      </p>
      <div className="flex gap-2">
        <input
          aria-label="Message"
          placeholder="Say something"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={MAX_CHAT_LENGTH}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
          disabled={offline}
          className="field min-w-0 flex-1"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={sending || waiting || offline}
          className="button px-4!"
        >
          <PaperPlaneRightIcon size={20} weight="fill" aria-hidden />
        </button>
      </div>
      {text.length >= SHOW_COUNT_FROM && (
        <p className="px-1 pt-1.5 text-sm text-soft tabular-nums">
          {text.length} of {MAX_CHAT_LENGTH}
        </p>
      )}
    </form>
  );
}
