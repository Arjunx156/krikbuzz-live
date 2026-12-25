import { randomInt, randomUUID } from 'node:crypto';
import type { NewUser } from './users';

/** Everyone needs a name on the leaderboard, and cricket already has the best ones. */
const PLACES =
  `Silly Point,Short Leg,Long Stop,Fine Leg,Deep Cover,Third Man,Long On,Long Off,Mid On,
Mid Off,Square Leg,Leg Slip,Second Slip,Gully,Cow Corner,Extra Cover,Fly Slip,Sweeper`.split(
    /,\s*/,
  );

/** How the clean-up knows a guest. No real address can end in .invalid, so no mail ever goes out. */
export const GUEST_DOMAIN = '@guest.krikbuzz.invalid';

/** An account for somebody who only wants to play. "guest" is not a hash, so no password fits. */
export function newGuest(): NewUser {
  return {
    name: `${PLACES[randomInt(PLACES.length)]} ${randomInt(10, 100)}`,
    email: randomUUID() + GUEST_DOMAIN,
    passwordHash: 'guest',
  };
}
