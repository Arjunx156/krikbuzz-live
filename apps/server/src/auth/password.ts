// Native bcrypt, not bcryptjs: it hashes on a background thread. The JavaScript version blocks
// the thread that bowls and broadcasts, and ten logins at once stopped the match for 9.8 s.
import bcrypt from 'bcrypt';

const COST = 10;

let lastInLine: Promise<unknown> = Promise.resolve();

/**
 * One hash at a time. A small host gives the whole process a tenth of a CPU, and four hashes
 * side by side use it up before the match gets a turn. Queueing them costs logins nothing overall.
 */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = lastInLine.then(work);
  lastInLine = result.catch(() => {}); // a failed hash must not block the ones behind it
  return result;
}

export const hashPassword = (password: string) => inTurn(() => bcrypt.hash(password, COST));

// Compared against when the email is unknown, so both failures take the same time and the
// response does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('no such user', COST);

export async function verifyPassword(password: string, hash: string | undefined): Promise<boolean> {
  const matches = await inTurn(() => bcrypt.compare(password, hash ?? DUMMY_HASH));
  return hash !== undefined && matches;
}
