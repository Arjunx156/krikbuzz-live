import { create } from 'zustand';

export type Theme = 'night' | 'day' | 'system';

export interface Prefs {
  theme: Theme;
  /** Screen readers hear every ball instead of the main moments. */
  announceAll: boolean;
  /** Vibrate on wickets. Phones only. */
  buzz: boolean;
}

const KEY = 'kbz_prefs';
const DEFAULTS: Prefs = { theme: 'night', announceAll: false, buzz: false };

/** Runs before the first paint, so a day-match fan never sees a flash of night. */
export const THEME_SCRIPT = `try{var t=JSON.parse(localStorage.getItem('${KEY}')||'{}').theme;if(t==='day'||(t==='system'&&matchMedia('(prefers-color-scheme: light)').matches))document.documentElement.dataset.theme='day'}catch(e){}`;

function applyTheme(theme: Theme): void {
  const day =
    theme === 'day' || (theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = day ? 'day' : 'night';
}

interface PrefsStore extends Prefs {
  load: () => void;
  change: (change: Partial<Prefs>) => void;
}

/** Holds the defaults until load() runs in the browser, so the server renders the same thing. */
export const usePrefs = create<PrefsStore>((set, get) => ({
  ...DEFAULTS,
  load: () => {
    try {
      set(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>);
    } catch {
      // unreadable or blocked storage just means defaults
    }
  },
  change: (change) => {
    set(change);
    const { theme, announceAll, buzz } = get();
    applyTheme(theme);
    try {
      localStorage.setItem(KEY, JSON.stringify({ theme, announceAll, buzz }));
    } catch {
      // private browsing can refuse; the choice still holds for this visit
    }
  },
}));
