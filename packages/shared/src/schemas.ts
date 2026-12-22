import { z } from 'zod';
import { BUCKETS } from './predictions';
import { MAX_CHAT_LENGTH } from './types';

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

export const predictionBody = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(0).max(19),
  bucket: z.enum(BUCKETS),
});

export const chatBody = z.object({
  text: z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(MAX_CHAT_LENGTH)),
});

export const askBody = z.object({ question: z.string().trim().min(1).max(300) });

export const simulateBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('speed'), ballMs: z.number().int().min(1000).max(3000) }),
  z.object({ action: z.literal('inject'), event: z.enum(['wicket', 'four', 'six', 'wide']) }),
  z.object({ action: z.literal('restart') }),
  z.object({ action: z.literal('start') }),
]);

export type SimulateBody = z.infer<typeof simulateBody>;
