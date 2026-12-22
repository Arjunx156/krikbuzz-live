'use client';

import { TEAM_NAMES, type Ball } from '@krikbuzz/shared';
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LazyPortrait } from '@/components/LazyPortrait';
import { buildFeed, dismissal, outcome, plural, whoToWhom, type FeedRow } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { useStill } from '@/lib/prefs';
import { worldOf } from '@/lib/teams';
import { toneOf } from './OverTiles';

/** Three overs, then eight more at a time. */
const FIRST = 18;
const MORE = 48;

/**
 * Every ball, newest first. A dot is a whisper and a wicket is a headline, so a fan coming back
 * can scroll and see the shape of what they missed. Touching a ball plays it again on the stage.
 */
export function BallLog({ onReplay }: { onReplay: (ball: Ball) => void }) {
  const balls = useMatch((state) => state.balls);
  const arrived = useMatch((state) => state.animate);
  const rows = useMemo(() => buildFeed(balls), [balls]);
  const [count, setCount] = useState(FIRST);
  const list = useRef<HTMLOListElement>(null);
  const newest = rows[0]?.key;
  const still = useStill();

  // the list is pushed down by the new row instead of jumping
  useLayoutEffect(() => {
    const first = list.current?.firstElementChild as HTMLElement | null;
    if (!first || !arrived || still) return;
    list.current!.animate(
      [{ transform: `translateY(-${first.offsetHeight}px)` }, { transform: 'none' }],
      { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
  }, [newest, arrived, still]);

  return (
    <section aria-labelledby="log-title" className="pt-10 pb-4">
      <div className="px-4 pb-4 sm:px-6">
        <h2 id="log-title" className="heading">
          Ball by ball
        </h2>
        <p className="mt-1">Tap any ball to watch it again.</p>
      </div>
      {rows.length === 0 && <Waiting />}
      <div className="overflow-hidden">
        <ol ref={list}>
          {rows.slice(0, count).map((row) => (
            <li key={row.key}>
              {row.kind === 'ball' ? (
                <BallRow ball={row.ball} onReplay={onReplay} />
              ) : (
                <Divider row={row} />
              )}
            </li>
          ))}
        </ol>
      </div>
      {rows.length > count && (
        <div className="px-6 pt-6">
          <button
            type="button"
            className="button button-quiet"
            onClick={() => setCount(count + MORE)}
          >
            <span>Older balls</span>
          </button>
        </div>
      )}
    </section>
  );
}

function BallRow({ ball, onReplay }: { ball: Ball; onReplay: (ball: Ball) => void }) {
  const loud = ball.wicket !== null || ball.runsBat >= 4;
  if (!loud) {
    return (
      <button
        type="button"
        onClick={() => onReplay(ball)}
        className="group flex min-h-12 w-full items-center gap-4 px-4 text-left hover:bg-tint sm:px-6"
      >
        <span className="w-12 text-xl big-narrow">{ball.display}</span>
        <span className="flex-1">{whoToWhom(ball)}</span>
        <span className={ball.event === 'dot' ? '' : 'font-bold'}>{outcome(ball)}</span>
        <ReplayMark />
      </button>
    );
  }
  const big = ball.wicket || ball.runsBat === 6;
  return (
    <button
      type="button"
      onClick={() => onReplay(ball)}
      // an old boundary keeps the colours of the side that hit it
      style={worldOf(ball.battingTeam, ball.bowlingTeam)}
      className={`group relative flex w-full items-end gap-4 overflow-hidden px-4 text-left sm:px-6 ${toneOf(ball)} ${big ? 'pt-7 pb-4' : 'pt-4 pb-3'}`}
    >
      <span className="w-12 text-xl big-narrow">{ball.display}</span>
      <span className="min-w-0 flex-1">
        <span
          className={`block big transition-[font-stretch] duration-300 group-hover:[font-stretch:150%] ${big ? 'text-6xl' : 'text-4xl'}`}
        >
          {outcome(ball)}
        </span>
        <span className="mt-2 block pr-28 font-semibold">{dismissal(ball) ?? whoToWhom(ball)}</span>
      </span>
      <LazyPortrait
        role="umpire"
        team={ball.battingTeam}
        pose={ball.wicket ? 'out' : ball.runsBat === 6 ? 'six' : 'four'}
        from={big ? 1.02 : 1.12}
        to={big ? 2.32 : 2.08}
        // a four is waved wide, so he is turned round to keep his arm away from the words
        className={`absolute bottom-0 h-full max-h-32 ${big ? 'right-12 w-32' : 'right-9 w-52 -scale-x-100'}`}
      />
      <ReplayMark />
    </button>
  );
}

const ReplayMark = () => (
  <>
    <span className="sr-only">Watch again</span>
    <ArrowCounterClockwiseIcon
      size={20}
      weight="bold"
      aria-hidden
      className="shrink-0 self-center transition-transform duration-500 ease-out group-hover:-rotate-180"
    />
  </>
);

function Divider({ row }: { row: Exclude<FeedRow, { kind: 'ball' }> }) {
  const { score, battingTeam } = row.ball;
  if (row.kind === 'over') {
    const wickets = row.wickets === 0 ? '' : `, ${row.wickets} out`;
    return (
      <p className="flex items-baseline justify-between gap-4 bg-ink px-4 py-3 font-semibold text-sheet sm:px-6">
        <span>
          End of over {row.over}: {plural(row.runs, 'run')}
          {wickets}
        </span>
        <span className="text-xl big-narrow">
          {score.runs}/{score.wickets}
        </span>
      </p>
    );
  }
  const text =
    row.kind === 'innings'
      ? `${TEAM_NAMES[row.ball.bowlingTeam] ?? row.ball.bowlingTeam} need ${row.target}`
      : row.text;
  return (
    <div className="bg-ink px-4 py-8 text-sheet sm:px-6">
      <p className="heading">{text}</p>
      <p className="mt-2">
        {battingTeam} made {score.runs}/{score.wickets} in {score.overs} overs.
      </p>
    </div>
  );
}

const Waiting = () => (
  <div aria-hidden className="grid gap-2 px-4 sm:px-6">
    {[90, 60, 90, 75, 60].map((width, i) => (
      <div key={i} className="wait h-10 bg-tint" style={{ width: `${width}%` }} />
    ))}
  </div>
);
