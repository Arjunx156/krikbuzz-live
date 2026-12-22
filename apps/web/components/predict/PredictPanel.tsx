'use client';

import {
  BALLS_PER_OVER,
  BUCKETS,
  openOver,
  plural,
  totalRuns,
  type Ball,
  type Bucket,
  type OverId,
} from '@krikbuzz/shared';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Crest } from '@/components/Crest';
import { LoginButton } from '@/components/LoginButton';
import { ApiError, getPredictions, predict } from '@/lib/api';
import { currentOver } from '@/lib/feed';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';
import { MyCalls } from './MyCalls';

const HINTS: Record<Bucket, string> = {
  '0-5': 'quiet over',
  '6-10': 'about par',
  '11+': 'big over',
};

const same = (a: OverId, b: OverId) =>
  a.instance === b.instance && a.innings === b.innings && a.over === b.over;

/** "over 18", or which first over it is when a new innings or match is next. */
function nameOver(next: OverId, now: OverId | undefined): string {
  if (now && next.instance !== now.instance) return 'over 1 of the next match';
  if (now && next.innings !== now.innings) return 'over 1 of the next innings';
  return `over ${next.over + 1}`;
}

/** Call the runs in the next over before it starts. One call each, and it cannot be changed. */
export function PredictPanel() {
  const matchId = useMatchId();
  const session = useSession((state) => state.session);
  const token = session?.token;
  const mine = useMatch((state) => state.mine);
  const setMine = useMatch((state) => state.setMine);
  const last = useMatch((state) => state.balls.at(-1));
  const offline = useMatch((state) => state.connection.phase === 'offline');
  const [picked, setPicked] = useState<{ bucket: Bucket; over: OverId } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!token) return;
    getPredictions(matchId, token).then(setMine, () => undefined);
  }, [matchId, token, setMine]);

  if (!last) return <Skeleton />;
  const batting = last.battingTeam;
  const open = openOver(last);
  const name = nameOver(open, last);
  const called = mine.find((p) => same(p, open));
  // a tap from before the over started does not carry over to the next one
  const choice = picked && same(picked.over, open) ? picked.bucket : null;

  const confirm = async () => {
    if (!choice || !token) return;
    setSending(true);
    setProblem(null);
    try {
      const { innings, over } = open;
      const made = await predict(matchId, { innings, over, bucket: choice }, token);
      setMine([made, ...mine]);
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Not sent. Try again.');
    }
    setPicked(null);
    setSending(false);
  };

  return (
    <section aria-labelledby="predict-title">
      <div className="arena arena-quiet on-field rounded-2xl p-5">
        <Crest team={batting} className="watermark -top-10 -right-10 size-40" />
        <h2 id="predict-title" className="title text-3xl">
          Call {name}
        </h2>
        <p className="mt-1">How many runs will it go for?</p>
        <Countdown last={last} name={name} />
        <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label={`Runs in ${name}`}>
          {BUCKETS.map((bucket, i) => {
            const chosen = (called?.bucket ?? choice) === bucket;
            return (
              <button
                key={bucket}
                type="button"
                aria-pressed={chosen}
                disabled={!token || called !== undefined || sending || offline}
                onClick={() => setPicked({ bucket, over: open })}
                className="press grid min-h-32 content-between justify-items-start rounded-xl bg-raised p-3 text-left aria-pressed:bg-team aria-pressed:text-on-team"
              >
                <span aria-hidden className="level">
                  {BUCKETS.map((b, n) => (
                    <i key={b} data-on={n <= i || undefined} />
                  ))}
                </span>
                <span>
                  <span className="num block text-[1.75rem]">{bucket}</span>
                  <span className="text-sm">{HINTS[bucket]}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 min-h-12" role="status">
          {session === null && <LoginButton to="make calls" />}
          {choice && !called && (
            <div className="flex gap-2">
              <button
                type="button"
                className="button flex-1"
                disabled={sending}
                onClick={() => void confirm()}
              >
                Confirm {choice}
              </button>
              <button type="button" className="button button-quiet" onClick={() => setPicked(null)}>
                Cancel
              </button>
            </div>
          )}
          {called && (
            <p>
              <b>Your call is in: {called.bucket}.</b> 10 points if you are right, 3 if you are one
              box out.
            </p>
          )}
          {session && !choice && !called && !problem && (
            <p>10 points for the right box, 3 for the one next to it.</p>
          )}
          {problem && <p className="font-semibold">{problem}</p>}
        </div>
      </div>
      <InPlay />
      <MyCalls />
    </section>
  );
}

/** One mark for each legal ball before the over locks, filled in as they are bowled. */
function Countdown({ last, name }: { last: Ball; name: string }) {
  const left = BALLS_PER_OVER - last.ballInOver;
  return (
    <div className="mt-3 flex items-center gap-3 text-sm">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: BALLS_PER_OVER }, (_, i) => (
          <i
            key={i}
            className={`h-1.5 w-5 rounded-full ${i < last.ballInOver ? 'bg-accent' : 'bg-raised'}`}
          />
        ))}
      </span>
      <span>
        {left === 0 ? 'Locks on the next ball' : `Locks in about ${plural(left, 'ball')}`}
        <span className="sr-only">, when {name} starts</span>
      </span>
    </div>
  );
}

/** How the call for the over being bowled right now is doing. */
function InPlay() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const mine = useMatch((state) => state.mine);
  const last = balls.at(-1);
  const call = last && mine.find((p) => same(p, last));
  if (!call || call.points !== null) return null;
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  return (
    <p className="mt-3 panel-box px-4 py-3">
      Over {last.over + 1} is on. You called <b>{call.bucket}</b>, and it has gone for <b>{runs}</b>{' '}
      so far.
    </p>
  );
}

const Skeleton = () => <div aria-hidden className="wait h-88 rounded-2xl bg-field" />;
