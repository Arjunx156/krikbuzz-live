import { z } from 'zod';

const list = (text: string) => text.split(',').map((item) => item.trim());

const schema = z.object({
  PORT: z.coerce.number().int().default(8080),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().startsWith('postgres'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  // only for more than one server, which then share each match
  REDIS_URL: z.string().startsWith('redis').optional(),
  CORS_ORIGINS: z.string().default('http://localhost:3000').transform(list),
  AUTH_ATTEMPTS_PER_MIN: z.coerce.number().int().min(1).default(30),
  // the contest requires a ball at least every 3 seconds
  SIM_BALL_MS: z.coerce.number().int().min(20).max(3000).default(2500),
  SIM_SEED: z.coerce.number().int().default(20261221),
  SIM_AUTOSTART: z.stringbool().default(true),
  RING_BUFFER_SIZE: z.coerce.number().int().min(300).default(600),
  RETAIN_INSTANCES: z.coerce.number().int().min(2).default(50),
  // both keys are optional: without them the app answers from its own code and phrases
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z
    .string()
    .default('openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b')
    .transform(list),
  GROQ_RPM: z.coerce.number().int().min(1).default(10),
  GROQ_RPD: z.coerce.number().int().min(1).default(100),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_RPM: z.coerce.number().int().min(1).default(10),
  GEMINI_RPD: z.coerce.number().int().min(1).default(500),
});

export type Env = z.infer<typeof schema>;

/**
 * Reads and checks the environment. Names bad variables but never prints their values.
 * A variable left empty, as in .env.example, counts as not set.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const parsed = schema.safeParse(filled);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Bad environment, see .env.example:\n${problems.join('\n')}`);
}
