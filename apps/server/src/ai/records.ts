import { BALLS_PER_OVER } from '@krikbuzz/shared';
import {
  allBatters,
  allBowlers,
  ballsOf,
  bowlerFacts,
  cardsOf,
  standFacts,
  teamName,
  type MatchView,
  type Which,
} from './view';

/** A rate from three balls says nothing, so nobody counts before this many. */
const ENOUGH_FACED = 10;
const ENOUGH_BOWLED = BALLS_PER_OVER;

/** Everyone level at the top, or nobody when the best there is so far is nothing. */
function leaders<T>(lines: T[], of: (line: T) => number): T[] {
  const best = Math.max(0, ...lines.map(of));
  return best === 0 ? [] : lines.filter((line) => of(line) === best);
}

const provenBowlers = (view: MatchView, innings?: Which) =>
  cardsOf(view, innings).flatMap((card) =>
    card.bowling
      .filter((line) => line.legalBalls >= ENOUGH_BOWLED)
      .map((line) => bowlerFacts(line, card)),
  );

/** What there can be a record of in one match, and how to find who holds it. */
export const RECORDS = {
  sixes: (view: MatchView, innings?: Which) =>
    leaders(allBatters(view, innings), (batter) => batter.sixes),

  fours: (view: MatchView, innings?: Which) =>
    leaders(allBatters(view, innings), (batter) => batter.fours),

  boundaries: (view: MatchView, innings?: Which) =>
    leaders(
      allBatters(view, innings).map((b) => ({ ...b, boundaries: b.fours + b.sixes })),
      (batter) => batter.boundaries,
    ),

  ballsFaced: (view: MatchView, innings?: Which) =>
    leaders(allBatters(view, innings), (batter) => batter.balls),

  strikeRate: (view: MatchView, innings?: Which) =>
    leaders(
      allBatters(view, innings).filter((batter) => batter.balls >= ENOUGH_FACED),
      (batter) => batter.strikeRate,
    ),

  bestEconomy: (view: MatchView, innings?: Which) => {
    const bowlers = provenBowlers(view, innings);
    const best = Math.min(...bowlers.map((bowler) => bowler.economy));
    return bowlers.filter((bowler) => bowler.economy === best);
  },

  mostExpensive: (view: MatchView, innings?: Which) =>
    leaders(provenBowlers(view, innings), (bowler) => bowler.economy),

  biggestOver: (view: MatchView, innings?: Which) => {
    const overs = cardsOf(view, innings).flatMap((card) =>
      card.overs.map(({ over, runs, wickets }) => ({
        team: teamName(card.battingTeam),
        over: over + 1,
        bowler: ballsOf(view, card, over, over)[0]!.bowler,
        runs,
        wickets,
      })),
    );
    return leaders(overs, (over) => over.runs);
  },

  biggestPartnership: (view: MatchView, innings?: Which) => {
    const stands = cardsOf(view, innings).flatMap((card) =>
      card.partnerships.map((stand) => standFacts(stand, card)),
    );
    return leaders(stands, (stand) => stand.runs);
  },

  // these two are not a contest, so everybody who has one is in the list
  maidens: (view: MatchView, innings?: Which) =>
    allBowlers(view, innings).filter((bowler) => bowler.maidens > 0),

  ducks: (view: MatchView, innings?: Which) =>
    allBatters(view, innings).filter((batter) => batter.runs === 0 && batter.howOut !== 'not out'),
};

export type RecordOf = keyof typeof RECORDS;
