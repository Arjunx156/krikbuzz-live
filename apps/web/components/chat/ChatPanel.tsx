'use client';

import type { ChatMessage } from '@krikbuzz/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { getChat } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';
import { duration, useNow } from '@/lib/time';
import { Composer } from './Composer';

/** Close enough to the bottom that the fan is reading the newest messages. */
const NEAR_BOTTOM_PX = 120;

export function ChatPanel() {
  const matchId = useMatchId();
  const messages = useMatch((state) => state.chat);
  const addChat = useMatch((state) => state.addChat);
  const phase = useMatch((state) => state.connection.phase);
  const viewers = useMatch((state) => state.viewers);
  const live = phase === 'live' || phase === 'catching-up';
  const offline = phase === 'offline';
  const [failed, setFailed] = useState(false);

  // runs again after a dropped connection, to fetch what was said in the meantime
  const load = useCallback(() => {
    getChat(matchId).then(
      (history) => {
        addChat(history);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, [matchId, addChat]);
  useEffect(() => {
    if (live) load();
  }, [live, load]);

  return (
    <section aria-labelledby="chat-title" className="tool">
      <div className="flex items-baseline justify-between gap-4 max-lg:sr-only">
        <h2 id="chat-title" className="title text-2xl">
          Fan chat
        </h2>
        {viewers !== null && (
          <p className="text-soft tabular-nums">{viewers.toLocaleString('en-IN')} watching</p>
        )}
      </div>
      <div className="chat lg:mt-3">
        {messages ? (
          <Messages messages={messages} />
        ) : (
          <div className="flex-1 py-4">
            {offline && <p>The chat needs a connection.</p>}
            {!offline && !failed && <Skeleton />}
            {!offline && failed && (
              <>
                <p>Can&apos;t load the chat.</p>
                <button type="button" onClick={load} className="button button-quiet mt-3">
                  Try again
                </button>
              </>
            )}
          </div>
        )}
        <Composer offline={offline} />
      </div>
    </section>
  );
}

function Messages({ messages }: { messages: ChatMessage[] }) {
  const me = useSession((state) => state.session?.user.id);
  const now = useNow(30_000);
  const list = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [behind, setBehind] = useState(false);
  const newest = messages.at(-1)?.id;
  const isEmpty = newest === undefined;

  // before the first message there is no list yet
  const toBottom = () => list.current?.scrollTo({ top: list.current.scrollHeight });
  // follow the conversation, unless the fan has scrolled up to read something
  useLayoutEffect(() => {
    if (following.current) toBottom();
    else setBehind(true);
  }, [newest]);
  // on a phone the list may fill up while another tab is open, and a hidden list cannot scroll
  useEffect(() => {
    if (!list.current) return;
    const watcher = new ResizeObserver(() => {
      if (following.current) toBottom();
    });
    watcher.observe(list.current);
    return () => watcher.disconnect();
  }, [isEmpty]);

  if (isEmpty) {
    return (
      <p className="flex-1 py-4 text-soft">Quiet in here. Say something about that last over.</p>
    );
  }
  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={list}
        tabIndex={0}
        role="log"
        aria-label="Messages"
        onScroll={({ currentTarget: box }) => {
          following.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_BOTTOM_PX;
          if (following.current) setBehind(false);
        }}
        className="h-full overflow-y-auto overscroll-contain py-4 lg:pt-0"
      >
        <ul className="grid gap-4">
          {messages.map(({ id, userId, name, text, createdAt }) => (
            <li key={id} className="arrive flex gap-3">
              <Avatar id={userId} name={name} />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2">
                  <span className={`font-bold ${userId === me ? 'text-accent' : ''}`}>{name}</span>
                  <time dateTime={createdAt} className="text-sm text-soft" suppressHydrationWarning>
                    {ago(now - Date.parse(createdAt))}
                  </time>
                </p>
                <p className="line-clamp-8 break-words">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {behind && (
        <button
          type="button"
          onClick={toBottom}
          className="button absolute! bottom-3 left-1/2 min-h-11! -translate-x-1/2"
        >
          New messages
        </button>
      )}
    </div>
  );
}

const ago = (ms: number) => (ms < 60_000 ? 'now' : duration(ms));

const Skeleton = () => (
  <div aria-hidden className="grid gap-4">
    {[70, 45, 82, 58].map((width) => (
      <div key={width} className="wait h-11 rounded-lg bg-tint" style={{ width: `${width}%` }} />
    ))}
  </div>
);
