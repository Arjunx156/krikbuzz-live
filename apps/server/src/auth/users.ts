import type { PublicUser, Role } from '@krikbuzz/shared';
import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { users } from '../db/schema';

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
}

// passwordHash is left out on purpose: this is the only shape that leaves the server
const publicColumns = { id: users.id, email: users.email, name: users.name, role: users.role };

export class Users {
  private readonly db: NodePgDatabase;

  constructor(pool: pg.Pool) {
    this.db = drizzle(pool);
  }

  /** Null if the email is taken. The unique constraint decides, so two signups cannot race. */
  async create(user: NewUser): Promise<PublicUser | null> {
    const rows = await this.db
      .insert(users)
      .values(user)
      .onConflictDoNothing({ target: users.email })
      .returning(publicColumns);
    return rows[0] ?? null;
  }

  /** Creates or resets a known login. Only the seed script uses this. */
  async upsert(user: NewUser & { role: Role }): Promise<void> {
    const { name, passwordHash, role } = user;
    await this.db
      .insert(users)
      .values(user)
      .onConflictDoUpdate({ target: users.email, set: { name, passwordHash, role } });
  }

  async findForLogin(email: string): Promise<{ user: PublicUser; passwordHash: string } | null> {
    const rows = await this.db
      .select({ user: publicColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email));
    return rows[0] ?? null;
  }

  async roleOf(id: string): Promise<Role | null> {
    const rows = await this.db.select({ role: users.role }).from(users).where(eq(users.id, id));
    return rows[0]?.role ?? null;
  }
}
