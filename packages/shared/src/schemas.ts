import { z } from 'zod';
import { BUCKETS } from './predictions';
import { MAX_CHAT_LENGTH } from './types';

/**
 * Text as people see it. Control characters and every kind of space become one plain space, and
 * characters that show nothing or turn the line around are dropped. The two joiners stay, because
 * Hindi and other scripts are written with them.
 */
const asSeen = (text: string): string =>
  text
    .replace(/[\p{Cc}\p{Z}]+/gu, ' ')
    .replace(/(?![\u200C\u200D])\p{Cf}|[\u115F\u1160\u2800\u3164\uFFA0]/gu, '')
    .trim();
const HAS_LETTER = /[\p{L}\p{N}]/u;
const HAS_SOMETHING = /[^\s\u200C\u200D]/u;

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
// bcrypt ignores everything past 72 bytes, so a longer password would be a false promise. In most
// Indian scripts that is 24 letters, which is why it counts bytes.
const password = z
  .string()
  .refine((text) => new TextEncoder().encode(text).length <= 72, 'is too long');

export const signupBody = z.object({
  email,
  password: password.refine((text) => text.length >= 8, 'needs at least 8 characters'),
  name: z.string().transform(asSeen).pipe(z.string().max(60).regex(HAS_LETTER, 'needs a letter')),
});

export const loginBody = z.object({
  email,
  password: password.refine((text) => text !== '', 'is missing'),
});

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
    .transform(asSeen)
    .pipe(z.string().max(MAX_CHAT_LENGTH).regex(HAS_SOMETHING, 'is empty')),
});

export const askBody = z.object({
  question: z.string().transform(asSeen).pipe(z.string().max(300).regex(HAS_SOMETHING, 'is empty')),
});

export const simulateBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('speed'), ballMs: z.number().int().min(1000).max(3000) }),
  z.object({ action: z.literal('inject'), event: z.enum(['wicket', 'four', 'six', 'wide']) }),
  z.object({ action: z.literal('restart') }),
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('remove') }),
]);

/** Alerts may only go to the push services of real browsers, never to an address somebody made up. */
const PUSH_SERVICE =
  /^https:\/\/(fcm\.googleapis\.com|jmt17\.google\.com|[a-z0-9.-]+\.(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))\//;
const endpoint = z.string().max(1000).regex(PUSH_SERVICE, 'is not a push service');

export const subscribeBody = z.object({
  matchId,
  subscription: z.object({
    endpoint,
    keys: z.object({
      p256dh: z.string().regex(/^[\w-]{80,100}=*$/),
      auth: z.string().regex(/^[\w-]{16,32}=*$/),
    }),
  }),
});

export const unsubscribeBody = z.object({ endpoint });

export type SimulateBody = z.infer<typeof simulateBody>;
