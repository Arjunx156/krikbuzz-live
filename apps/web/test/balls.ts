import {
  addBall,
  buildScore,
  emptyScorecard,
  eventOf,
  formatOvers,
  isLegal,
} from '@krikbuzz/shared';
import type { Ball, Delivery } from '@krikbuzz/shared';

const DOT: Delivery = { runsBat: 0, extra: null, wicket: null, shot: null };
export const runs = (n: number): Delivery => ({ ...DOT, runsBat: n });
export const dot = DOT;
export const wide: Delivery = { ...DOT, extra: { type: 'wide', runs: 1 } };
export const bowled = (playerOut = 'Asha'): Delivery => ({
  ...DOT,
  wicket: { kind: 'bowled', playerOut, fielder: null },
});

interface Options {
  firstSeq?: number;
  instance?: number;
  number?: 1 | 2;
  target?: number | null;
}

/** Turns a list of deliveries into balls with correct scores, the way the server would. */
export function innings(
  deliveries: Delivery[],
  { firstSeq = 1, instance = 1, number = 1, target = null }: Options = {},
): Ball[] {
  let card: ReturnType<typeof emptyScorecard> | null = null;
  let legalBalls = 0;
  return deliveries.map((delivery, i) => {
    const over = Math.floor(legalBalls / 6);
    legalBalls += isLegal(delivery) ? 1 : 0;
    const ball: Ball = {
      ...delivery,
      type: 'ball',
      seq: firstSeq + i,
      matchId: 'demo',
      instance,
      innings: number,
      over,
      ballInOver: legalBalls - over * 6,
      display: formatOvers(legalBalls),
      battingTeam: number === 1 ? 'HAW' : 'PAN',
      bowlingTeam: number === 1 ? 'PAN' : 'HAW',
      batter: 'Asha',
      nonStriker: 'Bela',
      bowler: 'Chand',
      isLegal: isLegal(delivery),
      isFreeHit: false,
      event: eventOf(delivery),
      score: buildScore(0, 0, 0, target),
      commentary: null,
      commentarySource: null,
      sentAt: 1_000 * (firstSeq + i),
    };
    card ??= emptyScorecard(ball);
    addBall(card, ball);
    ball.score = buildScore(card.runs, card.wickets, card.legalBalls, target);
    return ball;
  });
}
