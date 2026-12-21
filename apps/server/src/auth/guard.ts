import type { FastifyRequest } from 'fastify';
import { HttpError } from '../errors';
import type { Identity, Tokens } from './jwt';
import type { Users } from './users';

declare module 'fastify' {
  interface FastifyRequest {
    user: Identity | null;
  }
}

const ROLE_CACHE_MS = 60_000;

/**
 * Route guards. They run as onRequest hooks, before the body is parsed, so a missing token is
 * always 401 and never hidden behind a 400 about the body.
 */
export function createGuards(tokens: Tokens, users: Users) {
  const adminsSeen = new Map<string, number>();

  async function requireAuth(request: FastifyRequest): Promise<void> {
    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const user = token ? await tokens.verify(token) : null;
    if (!user) throw new HttpError(401, 'unauthorized', 'Log in to do that.');
    request.user = user;
  }

  /** Checks the role in the database, so a demoted admin loses access within a minute. */
  async function requireAdmin(request: FastifyRequest): Promise<void> {
    await requireAuth(request);
    const { id } = request.user!;
    const seenAt = adminsSeen.get(id);
    if (seenAt !== undefined && Date.now() - seenAt < ROLE_CACHE_MS) return;
    if ((await users.roleOf(id)) !== 'admin') {
      adminsSeen.delete(id);
      throw new HttpError(403, 'forbidden', 'Admins only.');
    }
    adminsSeen.set(id, Date.now());
  }

  return { requireAuth, requireAdmin };
}

export type Guards = ReturnType<typeof createGuards>;
