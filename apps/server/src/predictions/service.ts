import {
  bucketOf,
  BUCKETS,
  endsOver,
  pointsFor,
  type Ball,
  type Bucket,
  type LeaderboardRow,
  type OverId,
  type Prediction,
} from '@krikbuzz/shared';
import type { FanStore } from '../db/fans';
import { HttpError } from '../errors';
import type { Hub } from '../realtime/hub';

const BOARD_SIZE = 50;
/** Sent to every fan after every over, so it stays short. The full board is one request away. */
const TOP = 10;

export interface Leaderboard {
  /** Which match the points are from. Null until somebody has some. */
  instance: number | null;
  rows: LeaderboardRow[];
}

const sameOver = (a: OverId, b: OverId) =>
  a.instance === b.instance && a.innings === b.innings && a.over === b.over;

/**
 * Fans call the runs in the next over. Which over is open comes from the last ball bowled
 * (openOver in the shared package), so there is no separate lock that could disagree with it.
 */
export class Predictions {
  private readonly boards = new Map<string, Leaderboard>();

  constructor(
    private readonly store: FanStore,
    private readonly hub: Hub,
  ) {}

  async add(
    matchId: string,
    userId: string,
    call: { innings: 1 | 2; over: number; bucket: Bucket },
    open: OverId,
  ): Promise<Prediction> {
    const { innings, over, bucket } = call;
    if (innings !== open.innings || over !== open.over) throw closed(call, open);
    const saved = await this.store.addPrediction(matchId, open, userId, bucket);
    // a ball was stored between our check and the insert
    if (saved === 'over_started') throw locked(over);
    if (saved === 'already_predicted') {
      throw new HttpError(409, 'already_predicted', 'You have already predicted this over.');
    }
    return saved;
  }

  mine(matchId: string, userId: string): Promise<Prediction[]> {
    return this.store.predictionsOf(matchId, userId);
  }

  leaderboard(matchId: string): Leaderboard {
    return this.boards.get(matchId) ?? { instance: null, rows: [] };
  }

  /** Adds the points up again. Also run when another server has scored an over. */
  async refresh(matchId: string): Promise<Leaderboard> {
    const board = await this.store.leaderboard(matchId, BOARD_SIZE);
    this.boards.set(matchId, board);
    return board;
  }

  forget(matchId: string): void {
    this.boards.delete(matchId);
  }

  /** Run after every ball. Most balls do not end an over, so most of the time it does nothing. */
  async afterBall(ball: Ball): Promise<void> {
    if (endsOver(ball)) await this.settle(ball.matchId, ball);
  }

  /**
   * Scores every over that is finished and still has predictions without points. Working from what
   * is stored, not from memory, means a restart in the middle of an over loses nobody's points.
   */
  async settle(matchId: string, last: Ball | undefined): Promise<void> {
    if (last) {
      const overs = await this.store.oversToScore(matchId, last.instance - 1, last.seq);
      for (const { runs, ...over } of overs) {
        if (sameOver(over, last) && !endsOver(last)) continue; // still being bowled
        const actual = bucketOf(runs);
        const points = Object.fromEntries(BUCKETS.map((pick) => [pick, pointsFor(pick, actual)]));
        await this.store.scoreOver(matchId, over, points as Record<Bucket, number>);
        this.hub.broadcast(matchId, { type: 'over_result', ...over, runs, bucket: actual });
      }
      if (overs.length === 0 && this.boards.has(matchId)) return; // nobody's points changed
    }
    const board = await this.refresh(matchId);
    if (board.instance === null) return;
    this.hub.broadcast(matchId, {
      type: 'leaderboard',
      instance: board.instance,
      top: board.rows.slice(0, TOP),
    });
  }
}

const locked = (over: number) =>
  new HttpError(423, 'locked', `Too late, over ${over + 1} has started.`);

/** Why a call for any over but the open one is turned away: too late, or too early. */
function closed(call: { innings: number; over: number }, open: OverId): HttpError {
  // in the last over of a match the open over is the next match's first
  const isNextMatch = open.innings === 1 && open.over === 0;
  const started =
    call.innings < open.innings ||
    (call.innings === open.innings && call.over < open.over) ||
    (isNextMatch && call.innings === 2);
  if (started) return locked(call.over);
  const openWindow = { innings: open.innings, over: open.over };
  return new HttpError(409, 'not_open', `Only over ${open.over + 1} can be predicted right now.`, {
    openWindow,
  });
}
