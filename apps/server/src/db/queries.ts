import { buildScore, eventOf, formatOvers } from '@krikbuzz/shared';
import type {
  Ball,
  CommentarySource,
  Delivery,
  EngineBall,
  ExtraType,
  MatchStatus,
  WicketKind,
} from '@krikbuzz/shared';
import type pg from 'pg';

export interface MatchRow {
  id: string;
  title: string;
  status: MatchStatus;
  instance: number;
  teamA: string;
  teamB: string;
  lastSeq: number;
}

/** What the matches row should say once a ball is stored. Team A bats first. */
export type MatchHeader = Pick<MatchRow, 'title' | 'status' | 'teamA' | 'teamB'>;

export interface CommentaryLine {
  seq: number;
  text: string;
  source: CommentarySource;
  provider: string | null;
  latencyMs: number | null;
}

interface BallRow {
  match_id: string;
  seq: number;
  instance: number;
  innings: 1 | 2;
  over_no: number;
  ball_in_over: number;
  batting_team: string;
  bowling_team: string;
  batter: string;
  non_striker: string;
  bowler: string;
  runs_bat: number;
  extra_type: ExtraType | null;
  extra_runs: number;
  is_legal: boolean;
  is_free_hit: boolean;
  wicket_kind: WicketKind | null;
  player_out: string | null;
  fielder: string | null;
  shot_angle: number | null;
  shot_distance: number | null;
  total_runs: number;
  total_wkts: number;
  legal_balls: number;
  target: number | null;
  created_at: Date;
  commentary: string | null;
  commentary_source: CommentarySource | null;
}

function rowToBall(r: BallRow): Ball {
  const delivery: Delivery = {
    runsBat: r.runs_bat,
    extra: r.extra_type && { type: r.extra_type, runs: r.extra_runs },
    wicket: r.wicket_kind && {
      kind: r.wicket_kind,
      playerOut: r.player_out ?? r.batter,
      fielder: r.fielder,
    },
    shot:
      r.shot_angle === null || r.shot_distance === null
        ? null
        : { angleDeg: r.shot_angle, distance: r.shot_distance },
  };
  return {
    type: 'ball',
    seq: r.seq,
    matchId: r.match_id,
    instance: r.instance,
    innings: r.innings,
    over: r.over_no,
    ballInOver: r.ball_in_over,
    display: formatOvers(r.legal_balls),
    battingTeam: r.batting_team,
    bowlingTeam: r.bowling_team,
    batter: r.batter,
    nonStriker: r.non_striker,
    bowler: r.bowler,
    ...delivery,
    isLegal: r.is_legal,
    isFreeHit: r.is_free_hit,
    score: buildScore(r.total_runs, r.total_wkts, r.legal_balls, r.target),
    event: eventOf(delivery),
    commentary: r.commentary,
    commentarySource: r.commentary_source,
    sentAt: r.created_at.getTime(),
  };
}

// One statement, one round trip. The `last_seq = $2` guard makes the insert safe to retry and
// safe to race: if this ball is already stored, or another server got there first, nothing is
// written and no row comes back.
const INSERT_BALL = `
with bumped as (
  update matches
  set last_seq = last_seq + 1, instance = $3, innings = $4, target = $5,
      title = $6, status = $7, team_a = $8, team_b = $9, batting_first = $8, updated_at = now()
  where id = $1 and last_seq = $2
  returning last_seq
)
insert into balls (
  match_id, seq, instance, innings, target, over_no, ball_in_over, batting_team, bowling_team,
  batter, non_striker, bowler, runs_bat, extra_type, extra_runs, is_legal, is_free_hit,
  wicket_kind, player_out, fielder, shot_angle, shot_distance, total_runs, total_wkts, legal_balls
)
select $1, last_seq, $3, $4, $5, $10::smallint, $11::smallint, $12, $13,
  $14, $15, $16, $17::smallint, $18, $19::smallint, $20::boolean, $21::boolean,
  $22, $23, $24, $25::smallint, $26::real, $27::int, $28::smallint, $29::int
from bumped
returning seq`;

const SELECT_BALLS = `
select b.*, c.text as commentary, c.source as commentary_source
from balls b left join commentary c on c.match_id = b.match_id and c.seq = b.seq`;

export class Store {
  constructor(private readonly pool: pg.Pool) {}

  /** Stores the ball as expectedSeq + 1. Returns its seq, or null if that seq is taken. */
  async insertBall(
    ball: EngineBall,
    expectedSeq: number,
    header: MatchHeader,
  ): Promise<number | null> {
    const query: pg.QueryConfig & { query_timeout: number } = {
      name: 'insert_ball',
      text: INSERT_BALL,
      // the next ball is due in 2.5 s, so give up early enough to retry
      query_timeout: 800,
      values: [
        ball.matchId,
        expectedSeq,
        ball.instance,
        ball.innings,
        ball.score.target,
        header.title,
        header.status,
        header.teamA,
        header.teamB,
        ball.over,
        ball.ballInOver,
        ball.battingTeam,
        ball.bowlingTeam,
        ball.batter,
        ball.nonStriker,
        ball.bowler,
        ball.runsBat,
        ball.extra?.type ?? null,
        ball.extra?.runs ?? 0,
        ball.isLegal,
        ball.isFreeHit,
        ball.wicket?.kind ?? null,
        ball.wicket?.playerOut ?? null,
        ball.wicket?.fielder ?? null,
        ball.shot?.angleDeg ?? null,
        ball.shot?.distance ?? null,
        ball.score.runs,
        ball.score.wickets,
        ball.score.legalBalls,
      ],
    };
    const { rows } = await this.pool.query<{ seq: number }>(query);
    return rows[0]?.seq ?? null;
  }

  /** Saves a ball's line of commentary. The first one saved wins. */
  async addCommentary(matchId: string, line: CommentaryLine): Promise<void> {
    const { seq, text, source, provider, latencyMs } = line;
    await this.pool.query(
      `insert into commentary (match_id, seq, text, source, provider, latency_ms)
       values ($1, $2, $3, $4, $5, $6) on conflict do nothing`,
      [matchId, seq, text, source, provider, latencyMs],
    );
  }

  /** Balls after `since`, oldest first. */
  async ballsSince(matchId: string, since: number, limit: number): Promise<Ball[]> {
    const { rows } = await this.pool.query<BallRow>({
      name: 'balls_since',
      text: `${SELECT_BALLS} where b.match_id = $1 and b.seq > $2 order by b.seq limit $3`,
      values: [matchId, since, limit],
    });
    return rows.map(rowToBall);
  }

  /** The latest balls, oldest first. */
  async recentBalls(matchId: string, limit: number): Promise<Ball[]> {
    const { rows } = await this.pool.query<BallRow>(
      `${SELECT_BALLS} where b.match_id = $1 order by b.seq desc limit $2`,
      [matchId, limit],
    );
    return rows.map(rowToBall).reverse();
  }

  oldestSeq(matchId: string): Promise<number | null> {
    return this.minSeq('match_id = $1', [matchId]);
  }

  firstSeqOfInstance(matchId: string, instance: number): Promise<number | null> {
    return this.minSeq('match_id = $1 and instance = $2', [matchId, instance]);
  }

  private async minSeq(where: string, values: unknown[]): Promise<number | null> {
    const { rows } = await this.pool.query<{ seq: number | null }>(
      `select min(seq) as seq from balls where ${where}`,
      values,
    );
    return rows[0]?.seq ?? null;
  }

  /** The demo first, then the rest by id. */
  async listMatches(): Promise<MatchRow[]> {
    const { rows } = await this.pool.query<MatchRow>(
      `select id, title, status, instance, team_a as "teamA", team_b as "teamB",
         last_seq as "lastSeq"
       from matches order by id <> 'demo', id`,
    );
    return rows;
  }

  /** Adds the match row if it is new. An existing row is left alone. */
  async ensureMatch(id: string, instance: number, header: MatchHeader): Promise<void> {
    await this.pool.query(
      `insert into matches (id, title, status, instance, team_a, team_b, batting_first)
       values ($1, $2, $3, $4, $5, $6, $5) on conflict (id) do nothing`,
      [id, header.title, header.status, instance, header.teamA, header.teamB],
    );
  }

  /** The match and everything that hangs off it: balls, commentary, predictions and chat. */
  async deleteMatch(id: string): Promise<void> {
    await this.pool.query('delete from matches where id = $1', [id]);
  }

  /** Drops all but the newest `keep` instances of each match. last_seq is untouched. */
  async deleteOldInstances(keep: number): Promise<number> {
    const { rowCount } = await this.pool.query(
      `delete from balls b using matches m
       where b.match_id = m.id and b.instance <= m.instance - $1`,
      [keep],
    );
    return rowCount ?? 0;
  }

  async ping(): Promise<void> {
    await this.pool.query('select 1');
  }
}
