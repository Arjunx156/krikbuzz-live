import { plural, TEAM_NAMES } from '@krikbuzz/shared';
import { findPlayer, tools, type MatchView, type Source } from './tools';

// Most questions are one of about fifteen, and code answers those in a millisecond, for free.
// The catch is a question that only looks like one of them: "top scorer" is fine, "top scorer in
// the last world cup" is not. So the rule is: understand every single word, or leave it alone.

const KNOWN_WORDS = new Set(
  `a about all and any are as at balls ball bat batsman batsmen batted batter batters batting been
  behind best biggest bowl bowled bowler bowlers bowling boundaries boundary by bye byes can
  chase chasing could crease crr current currently deliveries delivery did dismissed do does
  doing down economy end extra extras face faced fall fallen far fell few figures final finish for
  four fours from game get gets getting give given go going gone got had happened has have he her
  highest him his hit hits how i in innings is it just last latest leading left leg made make many
  match me more most much need needed needs next no now of off on out over overs partnership
  playing please previous projected projection rate remain remaining required requires rrr run
  runrate runs score scorecard scored scorer scorers scores scoring so six sixes stand
  strike striker target team tell than that the their them there they this to today total totals
  took top up us was we were what whats when where which who whos wicket wickets wide wides win
  winning with won you`
    .split(/\s+/)
    .concat(Object.values(TEAM_NAMES).flatMap((name) => name.toLowerCase().split(' '))),
);

/** Things this match cannot know, whoever is asking. */
const CANNOT_KNOW =
  /\b(who|which team).*\b(will|going to|gonna|is gonna|likely to)\b.*\b(win|lose)\b|\bwho wins\b|\b(last|previous|next|other) (match|game)\b/;

export interface Found {
  answer: string;
  sources: Source[];
}

type Say = (lookup: Lookup, view: MatchView) => string | null;

/** Runs tools and remembers them, so the answer can show its working. */
class Lookup {
  readonly sources: Source[] = [];
  constructor(private readonly view: MatchView) {}

  use<Args, Result>(
    tool: keyof typeof tools,
    { run }: { run: (view: MatchView, args: Args) => Result },
    args: Args,
  ): Result {
    const result = run(this.view, args);
    this.sources.push({ tool, args, result });
    return result;
  }
}

export const cannotKnow = (question: string): boolean => CANNOT_KNOW.test(tidy(question));

const tidy = (question: string) =>
  question
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/'s\b/g, '')
    .replace(/['"]/g, '')
    .replace(/no-ball/g, 'no ball')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** An answer without a model, or null when the question has even one word we do not know. */
export function quickAnswer(question: string, view: MatchView): Found | null {
  let text = tidy(question);
  const player = findPlayer(view, text);
  const names = new Set(player?.toLowerCase().split(' '));

  // "over 7" and "7th over" count as understood, and so does "first innings"
  const overMatch = /\bover (\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th) over\b/.exec(text);
  const over = overMatch ? Number(overMatch[1] ?? overMatch[2]) : null;
  if (overMatch) text = text.replace(overMatch[0], 'over');
  const inningsMatch = /\b(first|1st|second|2nd) innings\b/.exec(text);
  let innings = inningsMatch ? (/first|1st/.test(inningsMatch[1]!) ? 1 : 2) : undefined;
  if (inningsMatch) text = text.replace(inningsMatch[0], 'innings');

  const words = text.split(' ');
  if (!words.every((word) => KNOWN_WORDS.has(word) || names.has(word))) return null;

  const team = Object.keys(TEAM_NAMES).find((code) =>
    TEAM_NAMES[code]!.toLowerCase()
      .split(' ')
      .some((word) => words.includes(word)),
  );
  const isBowling = /\b(bowl\w*|wickets?|economy)\b/.test(text);
  if (team) {
    const card = view.cards.find((c) => (isBowling ? c.bowlingTeam : c.battingTeam) === team);
    if (!card) return null;
    innings = card.innings;
  }

  const say = player
    ? over === null
      ? aboutPlayer(player, isBowling)
      : null
    : intentOf(text, over, innings as 1 | 2 | undefined);
  if (!say) return null;
  const lookup = new Lookup(view);
  const answer = say(lookup, view);
  return answer === null ? null : { answer, sources: lookup.sources };
}

/** The order matters: "required run rate" has to be tried before "run rate". */
function intentOf(text: string, over: number | null, innings?: 1 | 2): Say | null {
  const has = (pattern: RegExp) => pattern.test(text);
  const most = has(/\b(top|highest|leading|most|best|biggest)\b/);

  if (over !== null) return overSummary(() => ({ innings, over }));
  if (has(/\b(last|previous) (completed )?over\b/)) return overSummary(lastFullOver);
  if (has(/\b(this|current) over\b/)) return overSummary(overNow);
  if (has(/\b(last|latest|previous) (ball|delivery)\b|\bjust happened\b/)) return lastBall;
  if (most && has(/\b(six|sixes|four|fours|boundar\w+|over|partnership|stand)\b/)) return null;
  if (most && has(/\b(bowl\w*|wickets?|economy)\b/)) return bestBowler(innings);
  if (most && has(/\b(scor\w+|runs?|bat\w*)\b/)) return topScorer(innings);
  if (has(/\bproject\w+\b/)) return projection;
  if (has(/\b(required|rrr)\b/)) return requiredRate;
  if (has(/\b(run ?rate|crr|rate)\b/)) return currentRate;
  if (has(/\b(needs?|needed|requires|target|chas\w+)\b/)) return chase;
  if (has(/\b(extras?|wides?|byes?|no balls?)\b/)) return extras(innings);
  if (has(/\b(six|sixes|four|fours|boundar\w+)\b/)) return boundaries(innings);
  if (has(/\b(partnership|stand)\b/)) return partnership;
  if (has(/\b(last|latest|previous) wicket\b|\bwho (is|was|got|has got|has been) out\b/)) {
    return lastWicket(innings);
  }
  if (has(/\b(overs?|balls|deliveries)\b/) && has(/\b(left|remain\w*|more)\b/)) return ballsLeft;
  if (has(/\b(score\w*|total|wickets?|runs|winning|won|win)\b/)) return score(innings);
  if (has(/\b(who|which).*\b(bat\w*|crease|strike\w*|playing)\b/)) return atTheCrease;
  if (has(/\b(who|which).*\b(bowl\w*)\b/)) return bowlingNow;
  return null;
}

// --- the answers ---------------------------------------------------------------------------

const score =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const now = lookup.use('get_scoreboard', tools.get_scoreboard, {});
    if (innings === 1 && now.firstInnings) {
      const { team, runs, wickets, overs } = now.firstInnings;
      return `${team} made ${runs}/${wickets} in ${overs} overs.`;
    }
    if (innings === 2 && now.innings === 1) return 'The second innings has not started yet.';
    const total = `${now.battingTeam} are ${now.runs}/${now.wickets} after ${now.overs} overs.`;
    if (now.result) return `${now.result}. ${total}`;
    if (now.runsNeeded === null) return total;
    return `${total} They need ${plural(now.runsNeeded, 'run')} from ${plural(now.ballsLeft, 'ball')}.`;
  };

const chase: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', tools.get_scoreboard, {});
  if (now.target === null) {
    return `There is no target yet. ${now.battingTeam} are batting first and are ${now.runs}/${now.wickets}.`;
  }
  if (now.result) return `The target was ${now.target}. ${now.result}.`;
  return `The target is ${now.target}. ${now.battingTeam} need ${plural(now.runsNeeded!, 'run')} from ${plural(now.ballsLeft, 'ball')}.`;
};

const currentRate: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', tools.get_scoreboard, {});
  return `${now.battingTeam} are scoring at ${now.runRate} an over.`;
};

const requiredRate: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', tools.get_scoreboard, {});
  if (now.target === null) return 'There is no required rate until somebody is chasing a target.';
  if (now.requiredRate === null || now.result) return now.result && `${now.result}.`;
  return `${now.battingTeam} need ${now.requiredRate} an over. They are scoring at ${now.runRate}.`;
};

const ballsLeft: Say = (lookup) => {
  const now = lookup.use('get_scoreboard', tools.get_scoreboard, {});
  return `${plural(now.ballsLeft, 'ball')} left in this innings, with ${now.overs} overs bowled.`;
};

const projection: Say = (lookup) => {
  const found = lookup.use('get_projection', tools.get_projection, {});
  if (!('projectedTotal' in found))
    return 'This innings is a chase, so there is no projected total.';
  return `At the current run rate of ${found.atRunRate}, the projected total is ${found.projectedTotal}.`;
};

const topScorer =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const best = lookup.use('get_top_scorer', tools.get_top_scorer, { innings });
    if (!('name' in best)) return best.note;
    return `${best.name} of ${best.team}, with ${best.runs} from ${plural(best.balls, 'ball')}.`;
  };

const bestBowler =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const best = lookup.use('get_top_wicket_taker', tools.get_top_wicket_taker, { innings });
    if (!('name' in best)) return best.note;
    return `${best.name} of ${best.team}, with ${plural(best.wickets, 'wicket')} for ${best.runs} in ${best.overs} overs.`;
  };

const overSummary =
  (which: (view: MatchView) => { innings?: 1 | 2; over: number }): Say =>
  (lookup, view) => {
    const args = which(view);
    if (args.over < 1 || args.over > 20) return null;
    const over = lookup.use('get_over_summary', tools.get_over_summary, args);
    if (!('runs' in over)) return over.note;
    const wickets = over.wickets > 0 ? ` and ${plural(over.wickets, 'wicket')}` : '';
    const verb = over.finished ? 'went for' : 'has gone for';
    const out = over.out.length > 0 ? ` Out: ${over.out.join(' and ')}.` : '';
    return `Over ${over.over}, bowled by ${over.bowler}, ${verb} ${plural(over.runs, 'run')}${wickets}.${out}`;
  };

const overNow = ({ last }: MatchView) => ({ innings: last.innings, over: last.over + 1 });

/** The over before this one, unless this one is complete. Can be the end of the first innings. */
function lastFullOver(view: MatchView): { innings: 1 | 2; over: number } {
  const card = view.cards.at(-1)!;
  if (view.last.ballInOver === 6 && view.last.isLegal) return overNow(view);
  if (view.last.over > 0) return { innings: card.innings, over: view.last.over };
  const first = view.cards[0]!;
  return first === card ? overNow(view) : { innings: 1, over: first.overs.at(-1)!.over + 1 };
}

const lastBall: Say = (lookup) => {
  const [ball] = lookup.use('get_recent_balls', tools.get_recent_balls, { n: 1 });
  if (!ball) return null;
  return `Ball ${ball.ball}: ${ball.bowler} to ${ball.batter}, ${EVENT[ball.event]}.`;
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

const partnership: Say = (lookup) => {
  const { batters, runs, balls } = lookup.use('get_partnership', tools.get_partnership, {});
  if (batters.length < 2)
    return 'A wicket has just fallen, so the next partnership is about to start.';
  return `${batters.join(' and ')} have put on ${plural(runs, 'run')} from ${plural(balls, 'ball')}.`;
};

const atTheCrease: Say = (lookup, view) => {
  const { batters } = lookup.use('get_partnership', tools.get_partnership, {});
  const card = lookup.use('get_batting_card', tools.get_batting_card, {});
  if (!Array.isArray(card)) return null;
  const lines = batters.map((name) => {
    const line = card.find((row) => row.name === name)!;
    return `${name} is on ${line.runs} from ${plural(line.balls, 'ball')}`;
  });
  return lines.length > 0 ? `${lines.join(', and ')}.` : `${view.last.batter} has just got out.`;
};

const bowlingNow: Say = (lookup) => {
  const [ball] = lookup.use('get_recent_balls', tools.get_recent_balls, { n: 1 });
  const card = lookup.use('get_bowling_card', tools.get_bowling_card, {});
  const line = Array.isArray(card) ? card.find((row) => row.name === ball?.bowler) : null;
  if (!line) return null;
  return `${line.name} bowled the last ball, and has ${plural(line.wickets, 'wicket')} for ${line.runs} in ${line.overs} overs.`;
};

const extras =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const found = lookup.use('get_extras', tools.get_extras, { innings });
    if (!('total' in found)) return found.note;
    const { total, wides, noballs, byes, legbyes } = found;
    return `${plural(total, 'extra')}: ${plural(wides, 'wide')}, ${plural(noballs, 'no-ball')}, ${plural(byes, 'bye')} and ${plural(legbyes, 'leg bye')}.`;
  };

const boundaries =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const { teams, fours, sixes } = lookup.use('get_boundaries', tools.get_boundaries, { innings });
    if (teams.length === 0) return 'That innings has not been played yet.';
    const each = teams.map((team) => `${team.team} ${foursAndSixes(team)}`);
    const split = teams.length > 1 ? ` ${each.join(', ')}.` : '';
    return `${foursAndSixes({ fours, sixes })} so far.${split}`;
  };

const lastWicket =
  (innings?: 1 | 2): Say =>
  (lookup) => {
    const fell = lookup.use('get_fall_of_wickets', tools.get_fall_of_wickets, { innings });
    if (!Array.isArray(fell)) return fell.note;
    const last = fell.at(-1);
    if (!last) return 'No wicket has fallen in this innings yet.';
    return `${last.player} was the last to go, at ${last.runs}/${last.wicket} after ${last.overs} overs.`;
  };

function aboutPlayer(name: string, isBowling: boolean): Say {
  return (lookup) => {
    const found = lookup.use('get_player', tools.get_player, { name });
    if (!('name' in found)) return null;
    const { batting, bowling } = found;
    const bowled =
      bowling &&
      `${name} has ${plural(bowling.wickets, 'wicket')} for ${plural(bowling.runs, 'run')} in ${bowling.overs} overs.`;
    const batted =
      batting &&
      (batting.howOut === 'not out'
        ? `${name} is not out on ${batting.runs} from ${plural(batting.balls, 'ball')}, with ${foursAndSixes(batting)}.`
        : `${name} made ${batting.runs} from ${plural(batting.balls, 'ball')}, with ${foursAndSixes(batting)}. Out: ${batting.howOut}.`);
    const answer = isBowling ? (bowled ?? batted) : (batted ?? bowled);
    return answer ?? `${name} has not batted or bowled yet.`;
  };
}

const foursAndSixes = ({ fours, sixes }: { fours: number; sixes: number }) =>
  `${plural(fours, 'four')} and ${plural(sixes, 'six')}`;
