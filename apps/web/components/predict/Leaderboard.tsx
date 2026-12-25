'use client';

import type { LeaderboardRow } from '@krikbuzz/shared';
import { useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { getLeaderboard } from '@/lib/api';
import { useMatch, useMatchId } from '@/lib/match';
import { useSession } from '@/lib/session';

const SHOWN = 10;

/** Points from predictions in this match. The server sends a new table after every over. */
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
  const waiting = useMatch((state) =>
    state.mine.find((p) => p.points === null && p.instance === state.balls.at(-1)?.instance),
  );
  return (
    <section aria-labelledby="board-title" className="flex h-full flex-col">
      <h2 id="board-title" className="title text-2xl">
        Leaderboard
      </h2>
      <div tabIndex={0} className="mt-2 min-h-0 flex-1 xl:overflow-y-auto">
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
        <ol>
          {rows?.slice(0, SHOWN).map((row) => (
            <Row key={row.userId} row={row} mine={row === mine} />
          ))}
          {mine && mine.rank > SHOWN && <Row row={mine} mine />}
        </ol>
        {rows && !mine && (
          <p className="py-3 text-pretty text-soft">
            {waiting
              ? `You get points for your prediction when over ${waiting.over + 1} ends.`
              : rows.length > 0
                ? 'Predict an over to get on here.'
                : 'Nobody has points yet. Predictions are scored at the end of each over.'}
          </p>
        )}
      </div>
    </section>
  );
}

function Row({ row, mine }: { row: LeaderboardRow; mine: boolean }) {
  return (
    <li className={`flex min-h-14 items-center gap-3 ${mine ? 'font-bold' : ''}`}>
      <span className={`num w-6 text-3xl ${row.rank <= 3 ? '' : 'text-soft'}`}>{row.rank}</span>
      <Avatar id={row.userId} name={row.name} />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate">{row.name}</span>
        <span className="block text-sm font-normal text-soft">
          {mine && 'You: '}
          {row.exact} right of {row.predictions}
        </span>
      </span>
      <span className="num text-3xl">
        {row.points}
        <span className="sr-only"> points</span>
      </span>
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
