import type { PublicUser } from '@krikbuzz/shared';
import { create } from 'zustand';
import type { Session } from './api';

const TOKEN = 'kbz_token';
const USER = 'kbz_user';

interface SessionStore {
  /** Undefined until the browser's storage has been read, null when logged out. */
  session: Session | null | undefined;
  load: () => void;
  logIn: (session: Session) => void;
  logOut: () => void;
}

function read(): Session | null {
  try {
    const token = localStorage.getItem(TOKEN);
    const user = localStorage.getItem(USER);
    return token && user ? { token, user: JSON.parse(user) as PublicUser } : null;
  } catch {
    return null;
  }
}

export const useSession = create<SessionStore>((set) => ({
  session: undefined,
  load: () => set({ session: read() }),
  logIn: (session) => {
    localStorage.setItem(TOKEN, session.token);
    localStorage.setItem(USER, JSON.stringify(session.user));
    set({ session });
  },
  logOut: () => {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(USER);
    set({ session: null });
  },
}));

/** Where to go after logging in. Only paths on this site, never "//evil.example" or a full URL. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : '/match/demo';
}
