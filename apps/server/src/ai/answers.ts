import { plural, WICKETS_PER_INNINGS } from '@krikbuzz/shared';
import type { RecordOf } from './records';
import { tools, type Source, type ToolName } from './tools';
import { cardsOf, type MatchView, type Which } from './view';

// The sentences code answers with. Each one is built from lookups only, and is checked the same way
// as a sentence from a model before anybody sees it.

type Tools = typeof tools;

/** Runs lookups and remembers them, so an answer can show its working. */
export class Lookup {
  readonly sources: Source[] = [];
  constructor(readonly view: MatchView) {}

  use<Name extends ToolName>(
    tool: Name,
    args: Parameters<Tools[Name]['run']>[1],
  ): ReturnType<Tools[Name]['run']> {
    const run = tools[tool].run as (view: MatchView, args: unknown) => unknown;
    const result = run(this.view, args);
    this.sources.push({ tool, args, result });
    return result as ReturnType<Tools[Name]['run']>;
  }
}

/** Words an answer, or gives null when the question turns out not to be one for code. */
export type Say = (lookup: Lookup) => string | null;

/** "4.0" is 4 overs to a person, and "3.2" stays as it is. */
const inOvers = (overs: string) => plural(Number(overs), 'over');

/** "84/3", and "163 all out", which nobody calls 163/10. */
export const total = ({ runs, wickets }: { runs: number; wickets: number }) =>
  wickets === WICKETS_PER_INNINGS ? `${runs} all out` : `${runs}/${wickets}`;

/** "no wicket" reads better than "0 wickets". */
const wicketsIn = (n: number) => (n === 0 ? 'no wicket' : plural(n, 'wicket'));

const foursAndSixes = ({ fours, sixes }: { fours: number; sixes: number }) =>
  `${plural(fours, 'four')} and ${plural(sixes, 'six')}`;

/** ", with 2 fours and 1 six", without whichever there are none of. */
function withBoundaries({ fours, sixes }: { fours: number; sixes: number }): string {
  const hit = [fours > 0 && plural(fours, 'four'), sixes > 0 && plural(sixes, 'six')];
  const named = hit.filter(Boolean).join(' and ');
  return named && `, with ${named}`;
}

const listOf = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export const ORDINALS = `zeroth first second third fourth fifth sixth seventh eighth ninth tenth
  eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth
  twentieth`.split(/\s+/);

/** One sentence for the innings asked about, or for each one there has been. */
const eachInnings = (
  { view }: Lookup,
  innings: Which,
  line: (innings: 1 | 2) => string | null | undefined,
) =>
  cardsOf(view, innings)
    .flatMap((card) => line(card.innings) ?? [])
    .join(' ');

// --- the score and the chase ----------------------------------------------------------------

export const score =
  (innings: Which): Say =>
  (lookup) => {
    const now = lookup.use('get_scoreboard', {});
    if (innings === 1 && now.firstInnings) {
      const { team, overs } = now.firstInnings;
      return `${team} made ${total(now.firstInnings)} in ${inOvers(overs)}.`;
    }
    if (innings === 2 && now.innings === 1) return 'The second innings has not started yet.';
    const line = `${now.battingTeam} are ${total(now)} after ${inOvers(now.overs)}.`;
    if (now.result) return `${now.result}. ${line}`;
    if (now.runsNeeded === null) return line;
    return `${line} They need ${plural(now.runsNeeded, 'run')} from ${plural(now.ballsLeft, 'ball')}.`;
  };

export const bothTeams: Say = (lookup) => {
  const { firstInnings } = lookup.use('get_scoreboard', {});
  const now = score(undefined)(lookup);
  if (!firstInnings) return now;
  return `${firstInnings.team} made ${total(firstInnings)} in ${inOvers(firstInnings.overs)}. ${now}`;
};

/** What somebody who has just opened the page would want to hear. */
export const summary: Say = (lookup) => {
  const now = score(undefined)(lookup);
  const batter = lookup.use('get_top_scorer', {});
  const bowler = lookup.use('get_top_wicket_taker', {});
  if (!('name' in batter) || !('name' in bowler)) return now;
  return `${now} ${batter.name} has the most runs, ${batter.runs} from ${plural(batter.balls, 'ball')}, and ${bowler.name} the best bowling, ${wicketsIn(bowler.wickets)} for ${bowler.runs}.`;
};

export const sides: Say = (lookup) => {
  const { battingTeam, bowlingTeam, result } = lookup.use('get_scoreboard', {});
  if (result) return `${battingTeam} played ${bowlingTeam}. ${result}.`;
  return `${battingTeam} are batting and ${bowlingTeam} are bowling.`;
};

export const battedFirst: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', {});
  if (!now.firstInnings) return `${now.battingTeam} are batting first.`;
  return `${now.firstInnings.team} batted first and made ${total(now.firstInnings)}.`;
};

export const squads =
  (only?: string): Say =>
  (lookup) =>
    lookup
      .use('get_squads', {})
      .filter(({ team }) => !only || team === only)
      .map(({ team, players }) => `${team}: ${listOf(players)}.`)
      .join(' ') || `${only} are not playing in this match.`;

export const notYet =
  (team: string, what: 'batted' | 'bowled'): Say =>
  (lookup) => {
    lookup.use('get_scoreboard', {});
    return `${team} have not ${what} yet.`;
  };

export const chase: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', {});
  if (now.target === null) {
    return `There is no target yet. ${now.battingTeam} are batting first and are ${total(now)}.`;
  }
  if (now.result) return `The target was ${now.target}. ${now.result}.`;
  return `The target is ${now.target}. ${now.battingTeam} need ${plural(now.runsNeeded!, 'run')} from ${plural(now.ballsLeft, 'ball')}.`;
};

export const runRate =
  (innings: Which): Say =>
  (lookup) => {
    const now = lookup.use('get_scoreboard', {});
    if (innings === 1 && now.firstInnings) {
      return `${now.firstInnings.team} scored at ${now.firstInnings.runRate} an over.`;
    }
    return `${now.battingTeam} are scoring at ${now.runRate} an over.`;
  };

export const requiredRate: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', {});
  if (now.target === null) return 'There is no required rate until somebody is chasing a target.';
  if (now.requiredRate === null || now.result) return now.result && `${now.result}.`;
  return `${now.battingTeam} need ${now.requiredRate} an over. They are scoring at ${now.runRate}.`;
};

export const ballsLeft: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', {});
  return `${plural(now.ballsLeft, 'ball')} left in this innings, with ${inOvers(now.overs)} bowled.`;
};

export const wicketsLeft: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', {});
  return `${now.battingTeam} have ${plural(now.wicketsLeft, 'wicket')} left. They are ${total(now)}.`;
};

export const projection: Say = (lookup) => {
  const found = lookup.use('get_projection', {});
  if (!('projectedTotal' in found))
    return 'This innings is a chase, so there is no projected total.';
  return `At the current run rate of ${found.atRunRate}, the projected total is ${found.projectedTotal}.`;
};

// --- who is best, and the most of anything ----------------------------------------------------

export const topScorer =
  (innings: Which): Say =>
  (lookup) => {
    const best = lookup.use('get_top_scorer', { innings });
    if (!('name' in best)) return best.note;
    return `${best.name} of ${best.team}, with ${best.runs} from ${plural(best.balls, 'ball')}.`;
  };

export const bestBowler =
  (innings: Which): Say =>
  (lookup) => {
    const best = lookup.use('get_top_wicket_taker', { innings });
    if (!('name' in best)) return best.note;
    return `${best.name} of ${best.team}, with ${wicketsIn(best.wickets)} for ${best.runs} in ${inOvers(best.overs)}.`;
  };

export const record =
  (of: RecordOf, innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_record', { of, innings });
    if (!Array.isArray(found)) return found.note;
    const [best] = found;
    if (!best) return null;

    if ('batters' in best) {
      return `${listOf(best.batters)} put on ${best.runs} from ${plural(best.balls, 'ball')} for ${best.team}, the biggest partnership.`;
    }
    if ('over' in best) {
      return `Over ${best.over} was the biggest. ${best.team} took ${plural(best.runs, 'run')} from ${best.bowler}.`;
    }
    if ('economy' in best) {
      const figures = `${plural(best.runs, 'run')} in ${inOvers(best.overs)}`;
      return of === 'bestEconomy'
        ? `${best.name} has the best economy, ${best.economy} an over, with ${figures}.`
        : `${best.name} is the most expensive, at ${best.economy} an over, with ${figures}.`;
    }
    if (of === 'strikeRate') {
      return `${best.name} has the best strike rate, ${best.strikeRate}, with ${best.runs} from ${plural(best.balls, 'ball')}.`;
    }
    if (of === 'ballsFaced') {
      return `${best.name} has faced the most balls, ${best.balls}, for ${plural(best.runs, 'run')}.`;
    }
    const { fours, sixes } = best;
    const count = of === 'sixes' ? sixes : of === 'fours' ? fours : fours + sixes;
    const names = found.flatMap((line) => ('name' in line ? line.name : []));
    return names.length === 1
      ? `${best.name} has hit the most ${of}, with ${count}.`
      : `${listOf(names)} have hit the most ${of}, with ${count} each.`;
  };

export const milestones =
  (runs: 50 | 100, innings: Which): Say =>
  (lookup) => {
    const { by, highest } = lookup.use('get_milestones', { runs, innings });
    if (by.length > 0) {
      const each = by.map((batter) => `${batter.name} (${batter.runs})`);
      return `${listOf(each)} ${by.length === 1 ? 'has' : 'have'} reached ${runs}.`;
    }
    if (!highest) return 'That innings has not been played yet.';
    return `Nobody has reached ${runs} yet. ${highest.name} has the most, with ${highest.runs}.`;
  };

export const maidens =
  (innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_record', { of: 'maidens', innings });
    if (!Array.isArray(found)) return 'Nobody has bowled a maiden yet.';
    const each = found.flatMap((line) => ('maidens' in line ? `${line.name} ${line.maidens}` : []));
    return `Maidens bowled: ${listOf(each)}.`;
  };

export const ducks =
  (innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_record', { of: 'ducks', innings });
    if (!Array.isArray(found)) return 'Nobody has been out for a duck yet.';
    return `Out for a duck: ${listOf(found.flatMap((line) => ('name' in line ? line.name : [])))}.`;
  };

/** The partnership for one wicket. The first is the openers. */
export const stand =
  (wicket: number, innings: Which): Say =>
  (lookup) =>
    eachInnings(lookup, innings, (which) => {
      const stands = lookup.use('get_partnerships', { innings: which });
      const found = Array.isArray(stands) && stands[wicket - 1];
      if (!found) return null;
      const added = `${plural(found.runs, 'run')} from ${plural(found.balls, 'ball')}`;
      return wicket === 1
        ? `${listOf(found.batters)} opened for ${found.team} and put on ${added}.`
        : `${listOf(found.batters)} of ${found.team} put on ${added} for the ${ORDINALS[wicket]} wicket.`;
    }) || 'There has been no such partnership yet.';

export const batterAt =
  (place: number, innings: Which): Say =>
  (lookup) =>
    eachInnings(lookup, innings, (which) => {
      const card = lookup.use('get_batting_card', { innings: which });
      const found = Array.isArray(card) && card[place - 1];
      if (!found) return null;
      const made = `${found.runs} from ${plural(found.balls, 'ball')}`;
      return `${found.name} is number ${place} for ${found.team}: ${made}, ${found.howOut}.`;
    }) || 'Nobody has batted that low yet.';

export const openedBowling =
  (innings: Which): Say =>
  (lookup) =>
    eachInnings(lookup, innings, (which) => {
      const card = lookup.use('get_bowling_card', { innings: which });
      if (!Array.isArray(card)) return null;
      const { name, team, wickets, runs, overs } = card[0]!;
      return `${name} opened the bowling for ${team}, with ${wicketsIn(wickets)} for ${runs} in ${inOvers(overs)}.`;
    });

// --- overs and balls --------------------------------------------------------------------------

export const overSummary =
  (over: number, innings: Which): Say =>
  (lookup) => {
    if (over < 1 || over > 20) return null;
    const found = lookup.use('get_over_summary', { over, innings });
    if (!('runs' in found)) return found.note;
    const { team, bowler, runs, wickets, balls, out, finished } = found;
    const took = finished ? 'made' : 'have made';
    const lost = wickets > 0 ? ` and lost ${plural(wickets, 'wicket')}` : '';
    const who = out.length > 0 ? ` Out: ${listOf(out)}.` : '';
    return `${team} ${took} ${plural(runs, 'run')}${lost} in over ${over}, bowled by ${bowler}: ${balls.join(', ')}.${who}`;
  };

/** The over being bowled, even when only one ball of it has been. */
export const thisOver: Say = (lookup) => {
  const { last } = lookup.view;
  return overSummary(last.over + 1, last.innings)(lookup);
};

/** The over before this one, unless this one is complete. Can be the end of the first innings. */
export const lastOver: Say = (lookup) => {
  const { cards, last } = lookup.view;
  const isComplete = last.ballInOver === 6 && last.isLegal;
  if (isComplete || (last.over === 0 && last.innings === 1)) return thisOver(lookup);
  if (last.over > 0) return overSummary(last.over, last.innings)(lookup);
  return overSummary(cards[0]!.overs.at(-1)!.over + 1, 1)(lookup);
};

/** Several overs in a row. "After 6 overs" is worth comparing, so both innings answer that. */
export const someOvers =
  (from: number, to: number, innings: Which): Say =>
  (lookup) => {
    if (from < 1 || to > 20 || from > to) return null;
    const { cards, last } = lookup.view;
    const got = cards.filter((card) => card.overs.length >= from);
    const wanted = innings
      ? [innings]
      : from === 1
        ? got.map((card) => card.innings)
        : [last.innings];
    const lines = wanted.flatMap((which) => {
      const found = lookup.use('get_overs', { from, to, innings: which });
      if (!('team' in found)) return [];
      const { team, runs, wickets, oversAfter } = found;
      if (from === 1) return `${team} were ${total(found)} after ${inOvers(oversAfter)}.`;
      const where = from === found.to ? `over ${from}` : `overs ${from} to ${found.to}`;
      return `${team} made ${plural(runs, 'run')} and lost ${wicketsIn(wickets)} in ${where}${withBoundaries(found)}.`;
    });
    return lines.join(' ') || 'Those overs have not been bowled yet.';
  };

export const lastOvers =
  (count: number): Say =>
  (lookup) => {
    const { last } = lookup.view;
    const done = last.ballInOver === 6 && last.isLegal ? last.over + 1 : last.over;
    if (done === 0) return thisOver(lookup);
    return someOvers(Math.max(1, done - count + 1), done, last.innings)(lookup);
  };

const EVENT: Record<string, string> = {
  dot: 'no run',
  single: 'one run',
  double: 'two runs',
  triple: 'three runs',
  four: 'four',
  six: 'six',
  wide: 'a wide',
  noball: 'a no-ball',
  bye: 'a bye',
  legbye: 'a leg bye',
  wicket: 'out',
};

export const lastBall: Say = (lookup) => {
  const [ball] = lookup.use('get_recent_balls', { n: 1 }).balls;
  return ball ? `Ball ${ball.ball}: ${ball.bowler} to ${ball.batter}, ${EVENT[ball.event]}.` : null;
};

export const lastBalls =
  (n: number): Say =>
  (lookup) => {
    if (n < 1 || n > 30) return null;
    const { runs, wickets, balls } = lookup.use('get_recent_balls', { n });
    const each = balls.map((ball) => EVENT[ball.event]).join(', ');
    return `Newest first: ${each}. That is ${plural(runs, 'run')} and ${wicketsIn(wickets)}.`;
  };

export const lastOf =
  (kind: 'four' | 'six' | 'boundary'): Say =>
  (lookup) => {
    const ball = lookup.use('get_last', { kind });
    if (!('batter' in ball)) return ball.note;
    const shot = ball.event === 'noball' ? `${ball.runs} with the no-ball` : `a ${ball.event}`;
    return `${ball.batter} hit ${shot} off ${ball.bowler} at ${ball.ball}.`;
  };

// --- who is out there ---------------------------------------------------------------------------

export const partnership: Say = (lookup) => {
  const { batters, runs, balls } = lookup.use('get_partnership', {});
  if (batters.length < 2)
    return 'A wicket has just fallen, so the next partnership is about to start.';
  return `${listOf(batters)} have put on ${plural(runs, 'run')} from ${plural(balls, 'ball')}.`;
};

export const atTheCrease: Say = (lookup) => {
  const { batters } = lookup.use('get_partnership', {});
  const card = lookup.use('get_batting_card', {});
  if (!Array.isArray(card)) return null;
  const lines = batters.map((name) => {
    const line = card.find((row) => row.name === name)!;
    return `${name} is on ${line.runs} from ${plural(line.balls, 'ball')}`;
  });
  return `${lines.join(', and ')}${batters.length < 2 ? ', and a new batter is coming in' : ''}.`;
};

export const facing: Say = (lookup) => {
  const { batters, onStrike } = lookup.use('get_partnership', {});
  if (onStrike) return `${onStrike} is on strike.`;
  return `A wicket has just fallen, so it depends who comes in. ${listOf(batters)} is still there.`;
};

export const bowlingNow: Say = (lookup) => {
  const [ball] = lookup.use('get_recent_balls', { n: 1 }).balls;
  const card = lookup.use('get_bowling_card', {});
  const line = Array.isArray(card) ? card.find((row) => row.name === ball?.bowler) : null;
  if (!line) return null;
  return `${line.name} bowled the last ball, and has ${wicketsIn(line.wickets)} for ${line.runs} in ${inOvers(line.overs)}.`;
};

// --- counts ---------------------------------------------------------------------------------------

export const extras =
  (innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_extras', { innings });
    if (!('total' in found)) return found.note;
    const { total, wides, noballs, byes, legbyes } = found;
    if (total === 0) return '0 extras so far.';
    return `${plural(total, 'extra')}: ${plural(wides, 'wide')}, ${plural(noballs, 'no-ball')}, ${plural(byes, 'bye')} and ${plural(legbyes, 'leg bye')}.`;
  };

export const boundaries =
  (innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_boundaries', { innings });
    if (found.teams.length === 0) return 'That innings has not been played yet.';
    const each = found.teams.map((team) => `${team.team} ${foursAndSixes(team)}`);
    const split = each.length > 1 ? ` ${each.join(', ')}.` : '';
    return `${foursAndSixes(found)} so far.${split}`;
  };

export const dots =
  (innings: Which): Say =>
  (lookup) => {
    const found = lookup.use('get_boundaries', { innings });
    if (found.teams.length === 0) return 'That innings has not been played yet.';
    const each = found.teams.map((team) => `${team.team} ${team.dots}`);
    const split = each.length > 1 ? `: ${each.join(', ')}` : '';
    return `${plural(found.dots, 'dot ball')} so far${split}.`;
  };

export const lastWicket =
  (innings: Which): Say =>
  (lookup) => {
    const fell = lookup.use('get_fall_of_wickets', { innings });
    if (!Array.isArray(fell)) return fell.note;
    const last = fell.at(-1);
    if (!last) return 'No wicket has fallen in this innings yet.';
    return `The last wicket was ${last.player}, ${last.howOut}, at ${last.runs}/${last.wicket} after ${inOvers(last.overs)}.`;
  };

export const nthWicket =
  (n: number, innings: Which): Say =>
  (lookup) =>
    eachInnings(lookup, innings, (which) => {
      const all = lookup.use('get_fall_of_wickets', { innings: which });
      const fell = Array.isArray(all) && all[n - 1];
      if (!fell) return null;
      return `${fell.player} was the ${ORDINALS[n]} ${fell.team} wicket, ${fell.howOut}, at ${fell.runs}/${fell.wicket} after ${inOvers(fell.overs)}.`;
    }) || 'That wicket has not fallen yet.';

// --- one player -------------------------------------------------------------------------------------

export type PlayerFact =
  'batting' | 'bowling' | 'strikeRate' | 'economy' | 'whenOut' | 'team' | 'either';

export const aboutPlayer =
  (name: string, about: PlayerFact): Say =>
  (lookup) => {
    const found = lookup.use('get_player', { name });
    if (!('team' in found)) return null;
    const { team, batting, bowling, whenOut } = found;
    if (about === 'team') return `${name} plays for ${team}.`;

    const bowled =
      bowling &&
      `${name} has ${wicketsIn(bowling.wickets)} for ${plural(bowling.runs, 'run')} in ${inOvers(bowling.overs)}.`;
    if (about === 'economy' && bowling) {
      return `${name} is going for ${bowling.economy} an over, with ${plural(bowling.runs, 'run')} in ${inOvers(bowling.overs)}.`;
    }
    if (about === 'bowling' || about === 'economy') return bowled ?? `${name} has not bowled yet.`;

    if (!batting) {
      return about === 'either' && bowled ? bowled : `${name} has not batted yet.`;
    }
    const made = `${batting.runs} from ${plural(batting.balls, 'ball')}`;
    if (about === 'strikeRate') {
      return `${name} has a strike rate of ${batting.strikeRate}, with ${made}.`;
    }
    if (!whenOut) return `${name} is not out on ${made}${withBoundaries(batting)}.`;
    if (about === 'whenOut') {
      return `${name} was out for ${batting.runs} at ${whenOut.runs}/${whenOut.wicket}, after ${inOvers(whenOut.overs)}: ${batting.howOut}.`;
    }
    return `${name} made ${made}${withBoundaries(batting)}. Out: ${batting.howOut}.`;
  };

/** For a comparison: both players' lines, and the fan can see who is ahead. */
export const twoPlayers =
  (names: string[], about: PlayerFact): Say =>
  (lookup) =>
    names.map((name) => aboutPlayer(name, about)(lookup)).join(' ');
