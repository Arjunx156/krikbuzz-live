import { becomeGuest, type Session } from './api';
import { useSession } from './session';

let making: Promise<Session> | undefined;

/**
 * Whoever is logged in, or a guest made on the spot. So the first call, message or question of a
 * new fan just works, instead of sending them to a form.
 */
export function whoIsPlaying(): Promise<Session> {
  const { session, logIn } = useSession.getState();
  if (session) return Promise.resolve(session);
  // two quick taps share one guest
  making ??= becomeGuest()
    .then((guest) => {
      logIn(guest);
      return guest;
    })
    .finally(() => (making = undefined));
  return making;
}
