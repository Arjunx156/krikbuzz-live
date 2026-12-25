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
import { Overlock, Sewn } from '@/components/Sewn';
import { ApiError, getPredictions, predict } from '@/lib/api';
import { currentOver } from '@/lib/feed';
import { useMatch, useMatchId } from '@/lib/match';
import { whoIsPlaying } from '@/lib/play';
import { useSession } from '@/lib/session';

const HINTS: Record<Bucket, string> = {
  '0-5': 'quiet over',
  '6-10': 'usual over',
  '11+': 'big over',
};

const same = (a: OverId, b: OverId) =>
  a.instance === b.instance && a.innings === b.innings && a.over === b.over;

/** Which first over it is, when a new innings or match is next. */
function placeOf(next: OverId, now: OverId): string {
  if (next.instance !== now.instance) return ' of the next match';
  return next.innings === now.innings ? '' : ' of the next innings';
}

/** Predict the runs in the next over before it starts. Once each, and it cannot be changed. */
export function PredictPanel() {
  const matchId = useMatchId();
  const token = useSession((state) => state.session?.token);
  const mine = useMatch((state) => state.mine);
  const setMine = useMatch((state) => state.setMine);
  const forgetMine = useMatch((state) => state.forgetMine);
  const addMine = useMatch((state) => state.addMine);
  const last = useMatch((state) => state.balls.at(-1));
  const offline = useMatch((state) => state.connection.phase === 'offline');
  const live = useMatch((state) => state.connection.phase === 'live');
  const [picked, setPicked] = useState<{ bucket: Bucket; over: OverId } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // again after a dropped connection, because overs may have been scored in the meantime
  useEffect(() => {
    if (!token) forgetMine();
    else if (live) getPredictions(matchId, token).then(setMine, () => undefined);
  }, [matchId, token, live, setMine, forgetMine]);

  if (!last) return <Skeleton />;
  const open = openOver(last);
  const place = placeOf(open, last);
  const name = `over ${open.over + 1}${place}`;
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
      <h2 id="predict-title" className="sr-only">
        Predict {name}
      </h2>
      <Sewn text={`Over ${open.over + 1}`} className="text-[5.5rem]" />
      <p className="mt-5 title text-xl">
        How many runs will {place ? `the first over${place}` : 'it'} go for?
      </p>
      <Countdown last={last} name={name} />
      <div
        className="buckets mt-5 grid grid-cols-3 gap-3"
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
              className="patch-button press"
            >
              <Overlock />
              <span className="num text-[min(3.25rem,14cqw)] font-extrabold! whitespace-nowrap">
                {bucket}
              </span>
              <span className="text-sm font-medium">{HINTS[bucket]}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid min-h-12 content-center text-balance" role="status">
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
            <b>Your prediction is in: {called.bucket}.</b> 10 points if you are right, 3 if you are
            one box out.
          </p>
        )}
        {!choice && !called && !problem && !tooLate && (
          <p>
            {offline
              ? 'Predictions need a connection.'
              : '10 points for the right box, 3 for the one next to it.'}
          </p>
        )}
        {tooLate && (
          <p className="font-semibold">
            Too late, over {picked.over.over + 1} has started. You can still predict {name}.
          </p>
        )}
        {problem && <p className="font-semibold">{problem}</p>}
      </div>
      <InPlay />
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
          <i key={i} data-kind={i < last.ballInOver ? 'dot' : 'empty'} className="ball size-5" />
        ))}
      </span>
      <span>
        {left === 0 ? 'Locks on the next ball' : `Locks in about ${plural(left, 'ball')}`}
        <span className="sr-only">, when {name} starts</span>
      </span>
    </div>
  );
}

/** How the prediction for the over being bowled right now is doing. */
function InPlay() {
  const balls = useMatch(useShallow((state) => currentOver(state.balls)));
  const mine = useMatch((state) => state.mine);
  const last = balls.at(-1);
  const call = last && mine.find((p) => same(p, last));
  if (!call || call.points !== null) return null;
  const runs = balls.reduce((sum, ball) => sum + totalRuns(ball), 0);
  return (
    <p className="mt-3 rounded-lg bg-tint px-4 py-3">
      Over {last.over + 1} is on. You said <b>{call.bucket}</b>, and it has gone for <b>{runs}</b>{' '}
      so far.
    </p>
  );
}

const Skeleton = () => <div aria-hidden className="wait h-80 rounded-lg bg-tint" />;
