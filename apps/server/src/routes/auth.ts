import { loginBody, signupBody } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { newGuest } from '../auth/guest';
import type { Tokens } from '../auth/jwt';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Users } from '../auth/users';
import { isAbusiveName, isAdvert } from '../chat/wordFilter';
import { HttpError } from '../errors';

export function authRoutes(
  app: FastifyInstance,
  users: Users,
  tokens: Tokens,
  attemptsPerMin: number,
): void {
  // counted per address, separately for signup and login
  const config = { rateLimit: { max: attemptsPerMin, timeWindow: '1 minute' } };

  app.post('/api/auth/signup', { config }, async (request, reply) => {
    const { email, name, password } = signupBody.parse(request.body);
    // names show up in chat and on the leaderboard, so they follow the same rules as a message
    if (isAbusiveName(name) || isAdvert(name)) {
      throw new HttpError(422, 'bad_name', 'Pick a different name.');
    }
    const user = await users.create({ email, name, passwordHash: await hashPassword(password) });
    if (!user) throw new HttpError(409, 'email_taken', 'That email already has an account.');
    return reply.code(201).send({ token: await tokens.sign(user), user });
  });

  // no hashing here, so it costs little, but every guest is a row in the database
  const guests = { rateLimit: { max: attemptsPerMin * 6, timeWindow: '1 hour' } };

  /** One tap and somebody can play: a judge or a fan should not have to make up a password. */
  app.post('/api/auth/guest', { config: guests }, async (_request, reply) => {
    const user = (await users.create(newGuest()))!;
    return reply.code(201).send({ token: await tokens.sign(user), user });
  });

  app.post('/api/auth/login', { config }, async (request) => {
    const { email, password } = loginBody.parse(request.body);
    const found = await users.findForLogin(email);
    const valid = await verifyPassword(password, found?.passwordHash);
    // the same answer for a wrong email and a wrong password
    if (!found || !valid) {
      throw new HttpError(401, 'invalid_credentials', 'Wrong email or password.');
    }
    return { token: await tokens.sign(found.user), user: found.user };
  });
}
