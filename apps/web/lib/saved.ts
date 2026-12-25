import type { Snapshot } from './api';
import type { MatchState, MatchStore } from './store';

// The last match seen, kept on the device. The service worker opens the page without a connection,
// and this puts the score in it.

const keyOf = (matchId: string) => `kbz_match_${matchId}`;

function snapshotOf({ summary, squads, balls, highlights }: MatchState): Snapshot | null {
  if (!summary || balls.length === 0) return null;
  const done = Object.entries(highlights).map(([key, lines]) => {
    const [instance, innings] = key.split('-').map(Number);
    return { instance: instance!, innings: innings as 1 | 2, highlights: lines };
  });
  return { match: summary, squads, balls, highlights: done };
}

export function savedMatch(matchId: string): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(matchId)) ?? 'null') as Snapshot | null;
  } catch {
    return null;
  }
}

/** Saves the match after every over, and whenever the page is put away. Returns how to stop. */
export function keepSaved(matchId: string, store: MatchStore): () => void {
  const save = () => {
    const snapshot = snapshotOf(store.getState());
    try {
      if (snapshot) localStorage.setItem(keyOf(matchId), JSON.stringify(snapshot));
    } catch {
      // storage is full or blocked: the match still works, just not without a connection
    }
  };
  const onHide = () => document.hidden && save();
  const stop = store.subscribe((now, before) => {
    if (now.balls.at(-1)?.over !== before.balls.at(-1)?.over) save();
  });
  document.addEventListener('visibilitychange', onHide);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', onHide);
    save();
  };
}
