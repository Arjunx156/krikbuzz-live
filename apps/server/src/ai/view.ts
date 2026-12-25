import {
  addToCards,
  ballName,
  beadText,
  formatOvers,
  howOutInWords,
  runRate,
  TEAM_NAMES,
  totalRuns,
  type Ball,
  type BatterLine,
  type BowlerLine,
  type Partnership,
  type Scorecard,
} from '@krikbuzz/shared';
import { fixture } from '../sim/players';

/** One match as the AI may see it: its stored balls, and the cards added up from them. */
export interface MatchView {
  /** Oldest first, this match only. */
  balls: Ball[];
  cards: Scorecard[];
  last: Ball;
  /** Everyone in both teams, whether or not they have batted or bowled yet. */
  squads: string[];
}

/** Keeps only the newest match, so an answer can never mix in the one before. */
export function viewOf(recent: Ball[]): MatchView | null {
  const last = recent.at(-1);
  if (!last) return null;
  const balls = recent.filter((ball) => ball.instance === last.instance);
  const squads = squadsOf(last.instance);
  return { balls, cards: balls.reduce<Scorecard[]>(addToCards, []), last, squads };
}

export function teamsOf(instance: number) {
  const { batFirst, bowlFirst } = fixture(instance);
  return [batFirst, bowlFirst].map(({ name, players }) => ({
    team: name,
    players: players.map((player) => player.name),
  }));
}

export const squadsOf = (instance: number): string[] =>
  teamsOf(instance).flatMap(({ players }) => players);

export const teamOf = (instance: number, player: string): string =>
  teamsOf(instance).find(({ players }) => players.includes(player))!.team;

export const teamName = (code: string) => TEAM_NAMES[code] ?? code;

/** An innings, or null or nothing when none was named. */
export type Which = 1 | 2 | null | undefined;

/** The innings asked for, or the one being played. */
export const cardOf = (view: MatchView, which?: Which) =>
  which ? view.cards.find((card) => card.innings === which) : view.cards.at(-1)!;

/** The innings asked for, or both. */
export const cardsOf = (view: MatchView, which?: Which) =>
  view.cards.filter((card) => !which || card.innings === which);

/** The balls of some overs of one innings. Overs count from 0 here, as they do on a ball. */
export const ballsOf = (view: MatchView, card: Scorecard, from: number, to: number) =>
  view.balls.filter(
    (ball) => ball.innings === card.innings && ball.over >= from && ball.over <= to,
  );

export const allBatters = (view: MatchView, which?: Which) =>
  cardsOf(view, which).flatMap((card) => card.batting.map((line) => batterFacts(line, card)));

export const allBowlers = (view: MatchView, which?: Which) =>
  cardsOf(view, which).flatMap((card) => card.bowling.map((line) => bowlerFacts(line, card)));

// --- the facts a lookup returns, with names a fan would use ---------------------------------

const perHundred = (runs: number, balls: number) =>
  balls === 0 ? 0 : Math.round((runs / balls) * 1000) / 10;

export const totalOf = (card: Scorecard) => ({
  team: teamName(card.battingTeam),
  runs: card.runs,
  wickets: card.wickets,
  overs: formatOvers(card.legalBalls),
  runRate: runRate(card.runs, card.legalBalls),
});

export const batterFacts = (
  { name, runs, balls, fours, sixes, out }: BatterLine,
  card: Scorecard,
) => ({
  name,
  team: teamName(card.battingTeam),
  runs,
  balls,
  fours,
  sixes,
  strikeRate: perHundred(runs, balls),
  howOut: out ? howOutInWords(out, out.bowler) : 'not out',
});

export const bowlerFacts = (line: BowlerLine, card: Scorecard) => ({
  name: line.name,
  team: teamName(card.bowlingTeam),
  overs: formatOvers(line.legalBalls),
  maidens: line.maidens,
  runs: line.runs,
  wickets: line.wickets,
  economy: runRate(line.runs, line.legalBalls),
});

export const standFacts = ({ batters, runs, balls }: Partnership, card: Scorecard) => ({
  team: teamName(card.battingTeam),
  batters,
  runs,
  balls,
});

export const ballFacts = (ball: Ball) => ({
  ball: ballName(ball),
  batter: ball.batter,
  bowler: ball.bowler,
  event: ball.event,
  runs: totalRuns(ball),
  out: ball.wicket?.playerOut ?? null,
});

/** "4", "W", "2nb", as on the scoreboard, with a word for the one that is only a dot there. */
export const shortly = (ball: Ball) => (ball.event === 'dot' ? 'dot' : beadText(ball));
