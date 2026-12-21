import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().default(8080),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().startsWith('postgres'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((s) => s.split(',').map((o) => o.trim())),
  AUTH_ATTEMPTS_PER_MIN: z.coerce.number().int().min(1).default(10),
  // the contest requires a ball at least every 3 seconds
  SIM_BALL_MS: z.coerce.number().int().min(20).max(3000).default(2500),
  SIM_SEED: z.coerce.number().int().default(20261221),
  SIM_AUTOSTART: z.stringbool().default(true),
  RING_BUFFER_SIZE: z.coerce.number().int().min(300).default(600),
  RETAIN_INSTANCES: z.coerce.number().int().min(2).default(50),
});

export type Env = z.infer<typeof schema>;

/** Reads and checks the environment. Names bad variables but never prints their values. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Bad environment, see .env.example:\n${problems.join('\n')}`);
}
