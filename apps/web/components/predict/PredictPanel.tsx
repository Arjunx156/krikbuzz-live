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
import { ApiError, getPredictions, predict } from '@/lib/api';
import { currentOver } from '@/lib/feed';
import { useMatch, useMatchId } from '@/lib/match';
import { whoIsPlaying } from '@/lib/play';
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
  const token = useSession((state) => state.session?.token);
  const mine = useMatch((state) => state.mine);
  const setMine = useMatch((state) => state.setMine);
  const addMine = useMatch((state) => state.addMine);
  const last = useMatch((state) => state.balls.at(-1));
  const offline = useMatch((state) => state.connection.phase === 'offline');
  const live = useMatch((state) => state.connection.phase === 'live');
  const [picked, setPicked] = useState<{ bucket: Bucket; over: OverId } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // again after a dropped connection, because overs may have been scored in the meantime
  useEffect(() => {
    if (!token) setMine([]);
    else if (live) getPredictions(matchId, token).then(setMine, () => undefined);
  }, [matchId, token, live, setMine]);

  if (!last) return <Skeleton />;
  const open = openOver(last);
  const name = nameOver(open, last);
  const called = mine.find((p) => same(p, open));
  // a tap from before the over started does not carry over to the next one
  const choice = picked && same(picked.over, open) ? picked.bucket : null;
  const tooLate = picked && !choice && !sending;

  const confirm = async () => {
    if (!choice) return;
    setSending(true);
    setProblem(null);
    try {
      const { innings, over } = open;
      const { token } = await whoIsPlaying();
      addMine(await predict(matchId, { innings, over, bucket: choice }, token));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Not sent. Try again.');
    }
    setPicked(null);
    setSending(false);
  };

  return (
    <section aria-labelledby="predict-title">
      <div className="on-grass shade px-(--gutter) pt-6 pb-5 max-lg:-mx-(--gutter) lg:rounded-lg lg:p-6">
        <h2 id="predict-title" className="painted text-[3.75rem] first-letter:uppercase">
          {name}
        </h2>
        <p className="mt-4 title text-xl">How many runs will it go for?</p>
        <Countdown last={last} name={name} />
        <div
          className="buckets mt-5 grid grid-cols-3 gap-2"
          role="group"
          aria-label={`Runs in ${name}`}
        >
          {BUCKETS.map((bucket) => {
            const chosen = (called?.bucket ?? choice) === bucket;
            return (
              <button
                key={bucket}
                type="button"
                aria-pressed={chosen}
                disabled={called !== undefined || sending || offline}
                onClick={() => setPicked({ bucket, over: open })}
                className="press grid min-h-28 content-between justify-items-start rounded-lg bg-white p-3 text-left text-[#13200e] aria-pressed:bg-six disabled:not-aria-pressed:opacity-60"
              >
                <span className="num text-[min(2.75rem,13cqw)] whitespace-nowrap">{bucket}</span>
                <span className="text-sm">{HINTS[bucket]}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 grid min-h-12 content-center" role="status">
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
          {!choice && !called && !problem && !tooLate && (
            <p>
              {offline
                ? 'Calls need a connection.'
                : '10 points for the right box, 3 for the one next to it.'}
            </p>
          )}
          {tooLate && (
            <p className="font-semibold">
              Too late, over {picked.over.over + 1} has started. You can still call {name}.
            </p>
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
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: BALLS_PER_OVER }, (_, i) => (
          <i
            key={i}
            className={`size-3 rounded-full ${i < last.ballInOver ? 'bg-white' : 'border-[1.5px] border-white/60'}`}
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
    <p className="mt-3 rounded-lg bg-tint px-4 py-3">
      Over {last.over + 1} is on. You called <b>{call.bucket}</b>, and it has gone for <b>{runs}</b>{' '}
      so far.
    </p>
  );
}

const Skeleton = () => <div aria-hidden className="wait h-96 rounded-lg bg-tint" />;
