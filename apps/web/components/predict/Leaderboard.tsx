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
  const live = useMatch((state) => state.connection.phase === 'live');
  const offline = useMatch((state) => state.connection.phase === 'offline');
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
  // again after a dropped connection, because overs may have been scored in the meantime
  useEffect(() => {
    if (live) load();
  }, [live, load]);

  const mine = rows?.find((row) => row.userId === me);
  return (
    <section aria-labelledby="board-title">
      <h2 id="board-title" className="title text-[1.75rem] lg:text-4xl">
        Leaderboard
      </h2>
      <div className="mt-4 border-t border-line pt-2">
        {!rows && offline && <p className="py-3">The leaderboard needs a connection.</p>}
        {!rows && !offline && !failed && <Skeleton />}
        {!rows && !offline && failed && (
          <div className="py-3">
            <p>Can&apos;t load the leaderboard.</p>
            <button type="button" onClick={load} className="button button-quiet mt-3">
              Try again
            </button>
          </div>
        )}
        {rows?.length === 0 && (
          <p className="py-3 text-soft">No points yet. Calls are scored at the end of each over.</p>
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
    <li className={`flex min-h-14 items-center gap-3 ${mine ? 'font-bold' : ''}`}>
      <span className={`num w-7 text-3xl ${row.rank <= 3 ? '' : 'text-soft'}`}>{row.rank}</span>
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
  <div aria-hidden className="grid gap-3 py-3">
    {[80, 62, 71, 55].map((width) => (
      <div key={width} className="wait h-6 rounded-lg bg-tint" style={{ width: `${width}%` }} />
    ))}
  </div>
);
