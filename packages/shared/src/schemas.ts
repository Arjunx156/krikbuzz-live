import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const signupBody = z.object({
  email,
  // bcrypt ignores everything past 72 bytes, so a longer password would be a false promise
  password: z.string().min(8).max(72),
  name: z.string().trim().min(1).max(60),
});

export const loginBody = z.object({ email, password: z.string().min(1).max(72) });

export const matchId = z.string().regex(/^[a-z0-9-]{1,32}$/);

/** A seq from a query string. Rejects "", "-1", "1.5" and "abc" instead of coercing them. */
export const seqParam = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number);

export const simulateBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('speed'), ballMs: z.number().int().min(1000).max(3000) }),
  z.object({ action: z.literal('inject'), event: z.enum(['wicket', 'four', 'six', 'wide']) }),
  z.object({ action: z.literal('restart') }),
  z.object({ action: z.literal('start') }),
]);

export type SimulateBody = z.infer<typeof simulateBody>;
