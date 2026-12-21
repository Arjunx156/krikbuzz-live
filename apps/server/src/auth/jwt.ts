import type { Role } from '@krikbuzz/shared';
import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';

const ISSUER = 'krikbuzz';
const ALGORITHM = 'HS256';

const claims = z.object({ sub: z.uuid(), name: z.string(), role: z.enum(['fan', 'admin']) });

export interface Identity {
  id: string;
  name: string;
  role: Role;
}

export class Tokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  sign({ id, name, role }: Identity): Promise<string> {
    return new SignJWT({ name, role })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(id)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(this.key);
  }

  /** Null for anything we did not sign, or that has expired. */
  async verify(token: string): Promise<Identity | null> {
    try {
      // naming the algorithm stops a token from choosing its own, such as "none"
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        algorithms: [ALGORITHM],
      });
      const { sub, name, role } = claims.parse(payload);
      return { id: sub, name, role };
    } catch {
      return null;
    }
  }
}
