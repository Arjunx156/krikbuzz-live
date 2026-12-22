'use client';

import type { LeaderboardRow } from '@krikbuzz/shared';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { getLeaderboard } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';

const SHOWN = 10;

/** Points from calls in this match. The server sends a new table after every over. */
export function Leaderboard() {
  const matchId = useMatchId();
  const rows = useMatch((state) => state.leaderboard);
  const setRows = useMatch((state) => state.setLeaderboard);
  const me = useSession((state) => state.session?.user.id);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    getLeaderboard(matchId).then(
      (board) => {
        setRows(board);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, [matchId, setRows]);
  useEffect(load, [load]);

  const mine = rows?.find((row) => row.userId === me);
  return (
    <section aria-labelledby="board-title">
      <h2 id="board-title" className="title text-2xl lg:text-3xl">
        Leaderboard
      </h2>
      <div className="mt-4 panel-box py-2">
        {!rows && !failed && <Skeleton />}
        {!rows && failed && (
          <div className="p-4">
            <p>Can&apos;t load the leaderboard.</p>
            <button type="button" onClick={load} className="button button-quiet mt-3">
              Try again
            </button>
          </div>
        )}
        {rows?.length === 0 && (
          <p className="p-4 text-soft">No points yet. Calls are scored at the end of each over.</p>
        )}
        <ol>
          {rows?.slice(0, SHOWN).map((row) => (
            <Row key={row.userId} row={row} mine={row === mine} />
          ))}
          {mine && mine.rank > SHOWN && <Row row={mine} mine />}
        </ol>
      </div>
    </section>
  );
}

function Row({ row, mine }: { row: LeaderboardRow; mine: boolean }) {
  return (
    <li
      className={`flex min-h-15 items-center gap-3 px-4 tabular-nums ${mine ? 'bg-raised font-bold' : ''}`}
    >
      <span className={`num w-7 text-3xl ${row.rank <= 3 ? 'text-accent' : 'text-soft'}`}>
        {row.rank}
      </span>
      <Avatar id={row.userId} name={row.name} />
      <span className="min-w-0 flex-1 truncate">
        {row.name}
        {mine && <span className="font-normal text-soft"> (you)</span>}
      </span>
      <span className="num text-3xl">{row.points}</span>
    </li>
  );
}

const Skeleton = () => (
  <div aria-hidden className="grid gap-3 p-4">
    {[80, 62, 71, 55].map((width) => (
      <div key={width} className="wait h-6 rounded-lg bg-raised" style={{ width: `${width}%` }} />
    ))}
  </div>
);
