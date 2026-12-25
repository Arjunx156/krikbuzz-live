import {
  BALLS_PER_OVER,
  eventOf,
  formatOvers,
  isBowlersWicket,
  isLegal,
  runsOffBowler,
  totalRuns,
} from './cricket';
import type { BallEvent, EngineBall, Wicket } from './types';

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: (Wicket & { bowler: string }) | null;
}

export interface BowlerLine {
  name: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
}

export interface OverLine {
  over: number;
  runs: number;
  wickets: number;
  /** Runs charged to the bowler. A maiden needs this to be 0, so byes do not spoil it. */
  bowlerRuns: number;
  events: BallEvent[];
}

export interface FallOfWicket {
  wicket: number;
  runs: number;
  overs: string;
  player: string;
}

/** What two batters have added together, extras included. */
export interface Partnership {
  batters: [string, string];
  runs: number;
  balls: number;
  /** False once one of them is out. */
  open: boolean;
}

export interface Scorecard {
  instance: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  batting: BatterLine[];
  bowling: BowlerLine[];
  overs: OverLine[];
  extras: { wides: number; noballs: number; byes: number; legbyes: number };
  fallOfWickets: FallOfWicket[];
  /** In the order they happened, so the last one is the pair at the crease. */
  partnerships: Partnership[];
}

const EXTRA_KEY = { wide: 'wides', noball: 'noballs', bye: 'byes', legbye: 'legbyes' } as const;

export function emptyScorecard(ball: EngineBall): Scorecard {
  return {
    instance: ball.instance,
    innings: ball.innings,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    batting: [],
    bowling: [],
    overs: [],
    extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0 },
    fallOfWickets: [],
    partnerships: [],
  };
}

function findOrAdd<T>(list: T[], matches: (item: T) => boolean, create: () => T): T {
  const found = list.find(matches);
  if (found) return found;
  const created = create();
  list.push(created);
  return created;
}

/**
 * Adds one ball to the card, in place. A card covers one innings, so the first ball of a new
 * innings needs a fresh card. Totals are summed here, not read from ball.score, so tests can
 * check the two against each other.
 */
export function addBall(card: Scorecard, ball: EngineBall): void {
  const runs = totalRuns(ball);
  const legal = isLegal(ball);

  const newBatter = (name: string): BatterLine => ({
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: null,
  });
  const batter = findOrAdd(
    card.batting,
    (b) => b.name === ball.batter,
    () => newBatter(ball.batter),
  );
  findOrAdd(
    card.batting,
    (b) => b.name === ball.nonStriker,
    () => newBatter(ball.nonStriker),
  );
  const bowler = findOrAdd(
    card.bowling,
    (b) => b.name === ball.bowler,
    () => ({ name: ball.bowler, legalBalls: 0, maidens: 0, runs: 0, wickets: 0 }),
  );
  const over = findOrAdd(
    card.overs,
    (o) => o.over === ball.over,
    () => ({ over: ball.over, runs: 0, wickets: 0, bowlerRuns: 0, events: [] }),
  );

  card.runs += runs;
  batter.runs += ball.runsBat;
  // a wide is not a ball faced; a no-ball is
  if (ball.extra?.type !== 'wide') batter.balls += 1;
  if (ball.runsBat === 4) batter.fours += 1;
  if (ball.runsBat === 6) batter.sixes += 1;

  bowler.runs += runsOffBowler(ball);
  if (ball.extra) card.extras[EXTRA_KEY[ball.extra.type]] += ball.extra.runs;

  over.runs += runs;
  over.bowlerRuns += runsOffBowler(ball);
  over.events.push(eventOf(ball));

  let stand = card.partnerships.at(-1);
  if (!stand?.open) {
    stand = { batters: [ball.batter, ball.nonStriker], runs: 0, balls: 0, open: true };
    card.partnerships.push(stand);
  }
  stand.runs += runs;
  if (ball.extra?.type !== 'wide') stand.balls += 1;

  if (legal) {
    card.legalBalls += 1;
    bowler.legalBalls += 1;
    if (ball.ballInOver === BALLS_PER_OVER && over.bowlerRuns === 0) bowler.maidens += 1;
  }

  if (ball.wicket) {
    const { playerOut } = ball.wicket;
    card.wickets += 1;
    over.wickets += 1;
    if (isBowlersWicket(ball)) bowler.wickets += 1;
    const line = card.batting.find((b) => b.name === playerOut);
    if (line) line.out = { ...ball.wicket, bowler: ball.bowler };
    card.fallOfWickets.push({
      wicket: card.wickets,
      runs: card.runs,
      overs: formatOvers(card.legalBalls),
      player: playerOut,
    });
    stand.open = false;
  }
}

/** Adds a ball to the right innings of a match. The first ball of a new match drops the old cards. */
export function addToCards(cards: Scorecard[], ball: EngineBall): Scorecard[] {
  const sameMatch = cards.filter((card) => card.instance === ball.instance);
  let card = sameMatch.find((c) => c.innings === ball.innings);
  if (!card) {
    card = emptyScorecard(ball);
    sameMatch.push(card);
  }
  addBall(card, ball);
  return sameMatch;
}
