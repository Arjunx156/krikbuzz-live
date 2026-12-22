import { totalRuns, type Ball, type Scorecard } from '@krikbuzz/shared';

export const totalOf = (balls: Ball[]): number =>
  balls.reduce((sum, ball) => sum + totalRuns(ball), 0);

/** "Aarav Kale" to "Kale". There is only room for one name on most screens. */
export const surname = (name: string): string => name.slice(name.lastIndexOf(' ') + 1);

/** Tall enough for the biggest over so far, and never so short that three singles look huge. */
export const tallestOver = (cards: Scorecard[]): number =>
  Math.max(16, ...cards.flatMap((card) => card.overs.map((over) => over.runs)));
