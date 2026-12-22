import { useSyncExternalStore } from 'react';
import { create } from 'zustand';

export interface Prefs {
  /** Nothing moves: one still picture per ball. */
  still: boolean;
  /** Screen readers hear every ball instead of the main moments. */
  announceAll: boolean;
  /** Vibrate on wickets. Phones only. */
  buzz: boolean;
}

const KEY = 'kbz_prefs';
const DEFAULTS: Prefs = { still: false, announceAll: false, buzz: false };

interface PrefsStore extends Prefs {
  load: () => void;
  change: (change: Partial<Prefs>) => void;
}

/** Holds the defaults until load() runs in the browser, so the server renders the same thing. */
export const usePrefs = create<PrefsStore>((set, get) => ({
  ...DEFAULTS,
  load: () => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
      set(saved);
      document.documentElement.toggleAttribute('data-still', saved.still === true);
    } catch {
      // unreadable or blocked storage just means defaults
    }
  },
  change: (change) => {
    set(change);
    const { still, announceAll, buzz } = get();
    document.documentElement.toggleAttribute('data-still', still);
    try {
      localStorage.setItem(KEY, JSON.stringify({ still, announceAll, buzz }));
    } catch {
      // private browsing can refuse; the choice still holds for this visit
    }
  },
}));

const QUERY = '(prefers-reduced-motion: reduce)';
const watch = (onChange: () => void) => {
  const media = matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/** True if the fan, or their device, has asked for no movement. */
export function useStill(): boolean {
  const byDevice = useSyncExternalStore(
    watch,
    () => matchMedia(QUERY).matches,
    () => false,
  );
  return usePrefs((prefs) => prefs.still) || byDevice;
}
