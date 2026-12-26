import type { Bucket, ChatMessage, LeaderboardRow, OverId, Prediction } from '@krikbuzz/shared';
import type pg from 'pg';
import { GUEST_DOMAIN } from '../auth/guest';

const UNIQUE_VIOLATION = '23505';

const PREDICTION = `id, match_id as "matchId", instance, innings, over_no as "over", bucket, points,
  created_at as "createdAt"`;

type PredictionRow = Omit<Prediction, 'createdAt'> & { createdAt: Date };
const toPrediction = (row: PredictionRow): Prediction => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

type ChatRow = Omit<ChatMessage, 'createdAt'> & { createdAt: Date };
const toMessage = (row: ChatRow): ChatMessage => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

export interface ModerationEntry {
  userId: string;
  matchId: string;
  text: string;
  verdict: 'allow' | 'block';
  layer: 'local' | 'llm' | 'failsafe';
  reason: string | null;
  latencyMs: number;
}

export interface AskEntry {
  userId: string;
  matchId: string;
  question: string;
  answer: string;
  refused: boolean;
  tools: unknown;
  latencyMs: number;
}

/** In days. Chat is about a match that by then has been over for a day. */
const KEEP_FOR = { chat_messages: 1, moderation_log: 14, ask_log: 14 };
/** A login lasts 7 days, so after 8 nobody can come back to a guest account. */
const KEEP_GUESTS_FOR = 8;

/** What fans write: predictions, chat and questions. Balls are in queries.ts. */
export class FanStore {
  constructor(private readonly pool: pg.Pool) {}

  /**
   * Saves a prediction. The database has the last word on both rules: it writes nothing once a
   * ball of that over is stored, and its unique constraint allows one per fan per over.
   */
  async addPrediction(
    matchId: string,
    { instance, innings, over }: OverId,
    userId: string,
    bucket: Bucket,
  ): Promise<Prediction | 'over_started' | 'already_predicted'> {
    try {
      const { rows } = await this.pool.query<PredictionRow>(
        `insert into predictions (match_id, instance, innings, over_no, user_id, bucket)
         select $1, $2, $3::smallint, $4::smallint, $5, $6
         where not exists (
           select 1 from balls
           where match_id = $1 and instance = $2 and innings = $3 and over_no = $4
         )
         returning ${PREDICTION}`,
        [matchId, instance, innings, over, userId, bucket],
      );
      return rows[0] ? toPrediction(rows[0]) : 'over_started';
    } catch (err) {
      if ((err as pg.DatabaseError).code === UNIQUE_VIOLATION) return 'already_predicted';
      throw err;
    }
  }

  /** One fan's latest predictions, newest first. */
  async predictionsOf(matchId: string, userId: string): Promise<Prediction[]> {
    const { rows } = await this.pool.query<PredictionRow>(
      `select ${PREDICTION} from predictions
       where match_id = $1 and user_id = $2 order by id desc limit 50`,
      [matchId, userId],
    );
    return rows.map(toPrediction);
  }

  /**
   * Overs that have balls and predictions without points, with the runs each has gone for. Only up
   * to one ball, because another server may already have stored the start of the next over.
   */
  async oversToScore(
    matchId: string,
    fromInstance: number,
    upToSeq: number,
  ): Promise<(OverId & { runs: number })[]> {
    const { rows } = await this.pool.query<OverId & { runs: number }>(
      `select p.instance, p.innings, p.over_no as "over",
         sum(b.runs_bat + b.extra_runs)::int as runs
       from (
         select distinct instance, innings, over_no from predictions
         where match_id = $1 and instance >= $2 and points is null
       ) p
       join balls b on b.match_id = $1 and b.instance = p.instance
         and b.innings = p.innings and b.over_no = p.over_no and b.seq <= $3
       group by p.instance, p.innings, p.over_no
       order by p.instance, p.innings, p.over_no`,
      [matchId, fromInstance, upToSeq],
    );
    return rows;
  }

  /** Gives every unscored prediction for one over its points. Safe to repeat. */
  async scoreOver(
    matchId: string,
    { instance, innings, over }: OverId,
    points: Record<Bucket, number>,
  ): Promise<void> {
    await this.pool.query(
      `update predictions set points = ($5::jsonb ->> bucket)::smallint
       where match_id = $1 and instance = $2 and innings = $3 and over_no = $4 and points is null`,
      [matchId, instance, innings, over, JSON.stringify(points)],
    );
  }

  /** The newest match that has points. A tie goes to whoever got one right first. */
  async leaderboard(
    matchId: string,
    limit: number,
  ): Promise<{ instance: number | null; rows: LeaderboardRow[] }> {
    const { rows } = await this.pool.query<LeaderboardRow & { instance: number }>(
      `select row_number() over (
           order by sum(p.points) desc,
             min(p.created_at) filter (where p.points = 10) nulls last, u.name
         )::int as rank,
         p.user_id as "userId", u.name, sum(p.points)::int as points,
         count(*)::int as predictions, (count(*) filter (where p.points = 10))::int as exact,
         p.instance
       from predictions p join users u on u.id = p.user_id
       where p.match_id = $1 and p.points is not null and p.instance = (
         select max(instance) from predictions where match_id = $1 and points is not null
       )
       group by p.user_id, u.name, p.instance
       order by rank limit $2`,
      [matchId, limit],
    );
    const instance = rows[0]?.instance ?? null;
    return { instance, rows: rows.map(({ instance: _, ...row }) => row) };
  }

  async addMessage(matchId: string, userId: string, text: string): Promise<ChatMessage> {
    const { rows } = await this.pool.query<ChatRow>(
      `with added as (
         insert into chat_messages (match_id, user_id, text) values ($1, $2, $3)
         returning id, user_id, text, created_at
       )
       select a.id, a.user_id as "userId", u.name, a.text, a.created_at as "createdAt"
       from added a join users u on u.id = a.user_id`,
      [matchId, userId, text],
    );
    return toMessage(rows[0]!);
  }

  /** The latest messages, oldest first. */
  async recentMessages(matchId: string, limit: number): Promise<ChatMessage[]> {
    const { rows } = await this.pool.query<ChatRow>(
      `select c.id, c.user_id as "userId", u.name, c.text, c.created_at as "createdAt"
       from chat_messages c join users u on u.id = c.user_id
       where c.match_id = $1 order by c.id desc limit $2`,
      [matchId, limit],
    );
    return rows.map(toMessage).reverse();
  }

  /** Old chat and logs, and old guests with everything they guessed. */
  async cleanUp(): Promise<void> {
    for (const [table, days] of Object.entries(KEEP_FOR)) {
      await this.pool.query(
        `delete from ${table} where created_at < now() - $1 * interval '1 day'`,
        [days],
      );
    }
    await this.pool.query(
      `delete from users where email like '%' || $1 and created_at < now() - $2 * interval '1 day'`,
      [GUEST_DOMAIN, KEEP_GUESTS_FOR],
    );
  }

  async logModeration(entry: ModerationEntry): Promise<void> {
    const { userId, matchId, text, verdict, layer, reason, latencyMs } = entry;
    await this.pool.query(
      `insert into moderation_log (user_id, match_id, text, verdict, layer, reason, latency_ms)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, matchId, text, verdict, layer, reason, latencyMs],
    );
  }

  async logAnswer(entry: AskEntry): Promise<void> {
    const { userId, matchId, question, answer, refused, tools, latencyMs } = entry;
    await this.pool.query(
      `insert into ask_log (user_id, match_id, question, answer, refused, tools, latency_ms)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, matchId, question, answer, refused, JSON.stringify(tools), latencyMs],
    );
  }
}
