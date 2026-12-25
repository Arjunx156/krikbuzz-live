'use client';

import { totalRuns } from '@krikbuzz/shared';
import { useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { columnsOf } from '@/lib/chart';
import { describeFocus, inFocus } from '@/lib/focus';
import { useMatch } from '@/lib/match';
import { nameOf } from '@/lib/teams';
import { kindOf } from './BallTile';

/** A quiet innings is drawn on this scale too, so that its bars do not look like a big one's. */
const AT_LEAST = 16;
const AXIS = [1, 5, 10, 15, 20];

const KEYS = [
  ['1 to 3', 'runs'],
  ['Four', 'four'],
  ['Six', 'six'],
  ['Out', 'wicket'],
] as const;

/**
 * The innings as twenty columns, with a block for every ball that brought runs. It is also a
 * slider: pick an over, and the ground and the feed show only that one. 0 is every over.
 */
export function InningsChart() {
  const balls = useMatch((state) => state.balls);
  const cards = useMatch((state) => state.cards);
  const focus = useMatch((state) => state.focus);
  const setFocus = useMatch((state) => state.setFocus);
  /** The column under the mouse. */
  const [over, setOver] = useState<number | null>(null);
  const card = cards.at(-1);
  const rival = cards.length > 1 ? cards[0] : undefined;
  const rivals = rival?.battingTeam;
  const columns = useMemo(() => columnsOf(balls, rival?.overs ?? []), [balls, rival]);

  const bowled = card?.overs.length ?? 0;
  const picked = focus && 'over' in focus ? focus.over + 1 : 0;
  const pick = (n: number) => {
    const next = Math.min(Math.max(n, 0), bowled);
    setFocus(next === 0 ? null : { over: next - 1 });
  };
  const at = ({ clientX, currentTarget }: MouseEvent<HTMLElement>): number => {
    const { left, width } = currentTarget.getBoundingClientRect();
    return Math.min(20, Math.floor(((clientX - left) / width) * 20) + 1);
  };
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (step) pick(picked + step);
    else if (event.key === 'Escape' || event.key === 'Home') pick(0);
    else if (event.key === 'End') pick(bowled);
    else return;
    event.preventDefault();
  };

  const shown = over !== null && over <= bowled ? { over: over - 1 } : focus;
  const most = Math.max(AT_LEAST, ...columns.map(({ runs, rival }) => Math.max(runs, rival ?? 0)));
  return (
    <section aria-labelledby="chart-title">
      <h2 id="chart-title" className="title text-xl">
        Runs in each over
      </h2>
      <div className="mt-1 mb-3 flex min-h-8 items-center text-[0.9375rem]">
        {shown && card ? (
          <p className="font-semibold tabular-nums">{describeFocus(shown, card)}</p>
        ) : (
          <Legend rival={rivals} />
        )}
        {focus && (
          <button type="button" onClick={() => setFocus(null)} className="link ml-auto min-h-8">
            Show every ball
          </button>
        )}
      </div>
      <div
        className="chart"
        style={{ '--most': most } as CSSProperties}
        role="slider"
        tabIndex={0}
        aria-label="Over to look at"
        aria-valuemin={0}
        aria-valuemax={bowled}
        aria-valuenow={picked}
        aria-valuetext={picked && card ? describeFocus({ over: picked - 1 }, card) : 'Every over'}
        onKeyDown={onKey}
        onClick={(event) => pick(at(event) === picked ? 0 : at(event))}
        onPointerMove={(event) => event.pointerType === 'mouse' && setOver(at(event))}
        onPointerLeave={() => setOver(null)}
      >
        {columns.map(({ scoring, wickets, rival }, i) => (
          <div key={i} data-picked={picked === i + 1 || undefined}>
            {scoring.map((ball) => (
              <i
                key={ball.seq}
                className="brick"
                data-kind={kindOf(ball)}
                data-faded={!inFocus(ball, focus) || undefined}
                style={{ '--runs': totalRuns(ball) } as CSSProperties}
              />
            ))}
            {Array.from({ length: wickets }, (_, n) => (
              <i key={n} className="brick" data-kind="wicket" />
            ))}
            {rival !== null && (
              <i
                className="rival"
                data-team={rivals}
                style={{ '--runs': rival } as CSSProperties}
              />
            )}
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1.5 grid grid-cols-20 text-center text-sm text-soft">
        {columns.map((_, i) => (
          <span key={i}>{AXIS.includes(i + 1) && i + 1}</span>
        ))}
      </div>
    </section>
  );
}

/** What the colours mean. */
const Legend = ({ rival }: { rival: string | undefined }) => (
  <ul aria-hidden className="flex flex-wrap items-center gap-x-4 gap-y-1 text-soft">
    {KEYS.map(([label, kind]) => (
      <li key={kind} className="flex items-center gap-1.5">
        <i className="key" data-kind={kind} />
        {label}
      </li>
    ))}
    {rival && (
      <li className="flex items-center gap-1.5">
        <i className="rival-key" data-team={rival} />
        {nameOf(rival)}
      </li>
    )}
  </ul>
);
