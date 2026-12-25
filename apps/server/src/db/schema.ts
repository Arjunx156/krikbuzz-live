import { desc, sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// Supabase serves the public schema over a web API. Row level security with no policies means that
// API sees nothing. The server is not affected, because it connects as the tables' owner.

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['fan', 'admin'] })
      .notNull()
      .default('fan'),
    createdAt: createdAt(),
  },
  (t) => [
    check('users_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('users_role', sql`${t.role} in ('fan', 'admin')`),
  ],
).enableRLS();

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    status: text('status', { enum: ['scheduled', 'live', 'innings_break', 'completed'] }).notNull(),
    instance: integer('instance').notNull().default(1),
    teamA: text('team_a').notNull(),
    teamB: text('team_b').notNull(),
    battingFirst: text('batting_first').notNull(),
    innings: smallint('innings').notNull().default(1),
    target: integer('target'),
    // never resets, not even when a new match starts under the same id
    lastSeq: bigint('last_seq', { mode: 'number' }).notNull().default(0),
    ballMs: integer('ball_ms').notNull().default(2500),
    paused: boolean('paused').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'matches_status',
      sql`${t.status} in ('scheduled', 'live', 'innings_break', 'completed')`,
    ),
  ],
).enableRLS();

export const balls = pgTable(
  'balls',
  {
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    instance: integer('instance').notNull(),
    innings: smallint('innings').notNull(),
    overNo: smallint('over_no').notNull(),
    ballInOver: smallint('ball_in_over').notNull(),
    battingTeam: text('batting_team').notNull(),
    bowlingTeam: text('bowling_team').notNull(),
    batter: text('batter').notNull(),
    nonStriker: text('non_striker').notNull(),
    bowler: text('bowler').notNull(),
    runsBat: smallint('runs_bat').notNull().default(0),
    extraType: text('extra_type', { enum: ['wide', 'noball', 'bye', 'legbye'] }),
    extraRuns: smallint('extra_runs').notNull().default(0),
    isLegal: boolean('is_legal').notNull(),
    isFreeHit: boolean('is_free_hit').notNull().default(false),
    wicketKind: text('wicket_kind', { enum: ['bowled', 'caught', 'lbw', 'runout', 'stumped'] }),
    playerOut: text('player_out'),
    fielder: text('fielder'),
    shotAngle: smallint('shot_angle'),
    shotDistance: real('shot_distance'),
    totalRuns: integer('total_runs').notNull(),
    totalWkts: smallint('total_wkts').notNull(),
    legalBalls: integer('legal_balls').notNull(),
    target: integer('target'),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seq] }),
    index('balls_match_instance_innings').on(t.matchId, t.instance, t.innings, t.seq),
    check('balls_innings', sql`${t.innings} in (1, 2)`),
    check('balls_extra_type', sql`${t.extraType} in ('wide', 'noball', 'bye', 'legbye')`),
    check(
      'balls_wicket_kind',
      sql`${t.wicketKind} in ('bowled', 'caught', 'lbw', 'runout', 'stumped')`,
    ),
  ],
).enableRLS();

export const commentary = pgTable(
  'commentary',
  {
    matchId: text('match_id').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    text: text('text').notNull(),
    source: text('source', { enum: ['llm', 'cache', 'template'] }).notNull(),
    provider: text('provider'),
    latencyMs: integer('latency_ms'),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seq] }),
    foreignKey({
      columns: [t.matchId, t.seq],
      foreignColumns: [balls.matchId, balls.seq],
    }).onDelete('cascade'),
    check('commentary_source', sql`${t.source} in ('llm', 'cache', 'template')`),
  ],
).enableRLS();

export const predictions = pgTable(
  'predictions',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    instance: integer('instance').notNull(),
    innings: smallint('innings').notNull(),
    overNo: smallint('over_no').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bucket: text('bucket', { enum: ['0-5', '6-10', '11+'] }).notNull(),
    points: smallint('points'),
    createdAt: createdAt(),
  },
  (t) => [
    // the real guard against double predictions, even from two tabs at once
    unique('predictions_one_per_over').on(t.matchId, t.instance, t.innings, t.overNo, t.userId),
    index('predictions_board')
      .on(t.matchId, t.instance, t.userId)
      .where(sql`${t.points} is not null`),
    check('predictions_bucket', sql`${t.bucket} in ('0-5', '6-10', '11+')`),
  ],
).enableRLS();

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('chat_recent').on(t.matchId, desc(t.id)),
    check('chat_text_length', sql`char_length(${t.text}) between 1 and 280`),
  ],
).enableRLS();

export const moderationLog = pgTable(
  'moderation_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id'),
    matchId: text('match_id'),
    text: text('text').notNull(),
    verdict: text('verdict', { enum: ['allow', 'block'] }).notNull(),
    layer: text('layer', { enum: ['local', 'llm', 'failsafe'] }).notNull(),
    reason: text('reason'),
    latencyMs: integer('latency_ms'),
    createdAt: createdAt(),
  },
  (t) => [
    check('moderation_verdict', sql`${t.verdict} in ('allow', 'block')`),
    check('moderation_layer', sql`${t.layer} in ('local', 'llm', 'failsafe')`),
  ],
).enableRLS();

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  matchId: text('match_id').notNull().default('demo'),
  /** Alerts stop when this match has ended. */
  untilInstance: integer('until_instance').notNull().default(0),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
  createdAt: createdAt(),
}).enableRLS();

export const askLog = pgTable('ask_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id'),
  matchId: text('match_id'),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  refused: boolean('refused').notNull(),
  tools: jsonb('tools'),
  latencyMs: integer('latency_ms'),
  createdAt: createdAt(),
}).enableRLS();
