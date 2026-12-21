import { signupBody, type Role } from '@krikbuzz/shared';
import { hashPassword } from '../auth/password';
import { Users } from '../auth/users';
import { createPool, waitForDb } from './pool';

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, FAN_EMAIL, FAN_PASSWORD } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');

const logins: { name: string; role: Role; email?: string; password?: string }[] = [
  { name: 'Demo Admin', role: 'admin', email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  { name: 'Demo Fan', role: 'fan', email: FAN_EMAIL, password: FAN_PASSWORD },
];

const pool = createPool(DATABASE_URL);
await waitForDb(pool);
const users = new Users(pool);
for (const { role, ...login } of logins) {
  // same rules as signup, so a seeded login always works on the login form
  const { email, name, password } = signupBody.parse(login);
  await users.upsert({ email, name, role, passwordHash: await hashPassword(password) });
  console.log(`seeded ${role} ${email}`);
}
await pool.end();
