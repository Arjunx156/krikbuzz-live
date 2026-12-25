import { TEAM_NAMES } from '@krikbuzz/shared';
import * as say from './answers';
import { Lookup, type PlayerFact, type Say } from './answers';
import { playersIn } from './names';
import type { Source } from './tools';
import type { MatchView } from './view';

// Most questions are one of about forty, and code answers those in a millisecond, for free.
// The catch is a question that only looks like one of them: "top scorer" is fine, "top scorer in
// the last world cup" is not. So the rule is: understand every single word, or leave it alone.

const TEAM_WORDS = Object.values(TEAM_NAMES).flatMap((name) => name.toLowerCase().split(' '));

export const KNOWN_WORDS = new Set(
  `a about all an and any anybody anyone are as at ball balls bat batsman batsmen batted batter
  batters batting be been behind best between big biggest boundaries boundary bowl bowled bowler
  bowlers bowling by bye byes came can catch caught centuries century chase chasing come compare
  conceded costliest could crease crr current currently deliveries delivery did dismissed do
  does doing dot dots down economical economy end ended expensive extra extras face faced facing
  fall fallen far fastest fell few fifties fifty figures final finish finished first for four
  fours from game get gets getting give given go goes going gone got had half hand hands
  happened happening has have he her highest him his hit hits how hundred hundreds i in innings
  is it just last latest leading least left leg made make many match max maximum me miss missed
  more most much nd need needed needing needs next no not now number of off on one or out over overs
  partnership partnerships per play played playing please previous projected projection quickest
  rate reached recap remain remaining required requires right rrr run rundown runrate runs score
  scorecard scored scorer scorers scores scoring second short side sides since six sixes so some
  stand standing still strike striker summarise summarize summary take taken takes taking target
  team teams tell than that the their them then there they this to today took top total totals
  up update us versus vs want was we were what whats when which who whom whos whose wicket
  wickets wide wides will win winning with won you your`
    .split(/\s+/)
    .concat(TEAM_WORDS),
);

/** Enough Hinglish for what people ask at a match. The last row has no use in English. */
const HINGLISH = [
  ['what', 'kya'],
  ['who', 'kaun kon kisne'],
  ['how many', 'kitna kitne kitni'],
  ['how', 'kaise'],
  ['when', 'kab'],
  ['most', 'sabse'],
  ['last', 'pichla pichle pichli aakhri akhri'],
  ['now', 'abhi'],
  ['needed', 'chahiye chaiye'],
  ['left', 'baki baaki bache bacha'],
  ['scored', 'banaye banaya banae'],
  ['hit', 'maare maara mara lagaye lagaya'],
  ['taken', 'liye liya'],
  ['fallen', 'gire gira giri'],
  ['came', 'aaye aaya aye'],
  ['happened', 'hua hui hue'],
  ['winning', 'jeet'],
  ['won', 'jeeta jeete jeeti'],
  ['will win', 'jeetega jeetegi jeetenge'],
  ['', 'hai hain zyada jyada mein ka ki ke ko ne se par raha rahi rahe kar batao bata aur yeh ye'],
].flatMap(([english, words]) =>
  words!.split(' ').map((word): [string, string] => [word, english!]),
);
const TO_ENGLISH = new Map(HINGLISH);

const NUMBERS =
  `zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen
  fifteen sixteen seventeen eighteen nineteen twenty`.split(/\s+/);
const ORDINALS = `zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh
  twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth
  twentieth`.split(/\s+/);
const NUMBER = `(${NUMBERS.join('|')})\\b`;
const inDigits = (word: string) => String(NUMBERS.indexOf(word));
/** Only next to "overs" or "balls", or after "7 to", because "four" and "six" are mostly shots. */
const COUNT = new RegExp(
  `\\b${NUMBER}(?= (overs|balls|deliveries)\\b)|(?<=\\bovers? )${NUMBER}`,
  'g',
);
const RANGE_END = new RegExp(`(?<=\\b\\d+ (to|and|till) )${NUMBER}`, 'g');
const NTH = new RegExp(`\\b(${ORDINALS.join('|')})(?= over\\b)`, 'g');

/** Things no scorecard can tell, whoever is asking and whatever they call it. */
const CANNOT_KNOW = [
  // what has not happened yet
  /\b(will|would|going to|gonna|likely to)\b.*\b(win|lose)\b|\bwho wins\b/,
  /\b(chances?|odds|probability|predict\w*)\b/,
  /\bnext (ball|over|wicket|batter|batsman|bowler|four|six|boundary)\b/,
  // any match but this one
  /\b(last|previous|next|other|another|yesterdays?|tomorrows?) (match|game)\b/,
  // what nobody stored
  /\b(toss|captain|coach|umpires?|weather|rain|raining|temperature|stadium|venue|crowd|world cup|ipl|career|all time|history)\b/,
];

const HELLO = /^(hi+|hello|hey|namaste|help|what can (i|you) (ask|do|answer))\b/;

export const cannotKnow = (question: string): boolean =>
  CANNOT_KNOW.some((pattern) => pattern.test(tidy(question)));

export const isHello = (question: string): boolean => HELLO.test(tidy(question));

/** Lower case, English, and nothing but words and numbers. */
function tidy(question: string): string {
  return question
    .replace(/\b(HAW|PAN|DEL|SUM)\b/g, (code) => TEAM_NAMES[code]!)
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/'s\b/g, '')
    .replace(/['"]/g, '')
    .replace(/no-ball/g, 'no ball')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b[a-z]+\b/g, (word) => TO_ENGLISH.get(word) ?? word)
    .replace(COUNT, inDigits)
    .replace(RANGE_END, inDigits)
    .replace(NTH, (word) => `${ORDINALS.indexOf(word)}th`)
    .replace(/ +/g, ' ')
    .trim();
}

interface Asked {
  /** The question with every part read below taken out. */
  text: string;
  innings?: 1 | 2;
  /** "Over 7", "the 7th over". */
  over?: number;
  /** "After 6 overs", "the powerplay", "overs 5 to 10". */
  overs?: { from: number; to: number };
  /** "The last 3 overs". */
  lastOvers?: number;
  /** "The last 6 balls". */
  lastBalls?: number;
}

/** Each of these takes its own words out of the question. The first one that fits wins. */
const PARTS: [RegExp, string, (match: string[]) => Partial<Asked>][] = [
  [/\bpower ?play\b/, 'overs', () => ({ overs: { from: 1, to: 6 } })],
  [/\bmiddle overs\b/, 'overs', () => ({ overs: { from: 7, to: 15 } })],
  [/\bdeath overs\b/, 'overs', () => ({ overs: { from: 16, to: 20 } })],
  [/\b(?:last|previous) (\d+) overs\b/, 'overs', ([n]) => ({ lastOvers: Number(n) })],
  [
    /\b(?:last|previous) (\d+) (?:balls|deliveries)\b/,
    'balls',
    ([n]) => ({ lastBalls: Number(n) }),
  ],
  [
    /\bovers? (\d+) (?:to|and|till) (\d+)\b/,
    'overs',
    ([from, to]) => ({ overs: { from: Number(from), to: Number(to) } }),
  ],
  [
    /\b(?:first|after|at|in) (?:over )?(\d+)(?: overs)\b|\bafter (?:over )?(\d+)(?: over)?\b/,
    'overs',
    ([a, b]) => ({ overs: { from: 1, to: Number(a ?? b) } }),
  ],
  [/\bover (\d+)\b|\b(\d+)(?:st|nd|rd|th) over\b/, 'over', ([a, b]) => ({ over: Number(a ?? b) })],
];

const INNINGS: [RegExp, 1 | 2][] = [
  [/\b(first|1st) (innings|team|side)\b/, 1],
  [/\b(second|2nd) (innings|team|side)\b/, 2],
];

/** Reads the overs, balls and innings out of a question. */
function read(question: string): Asked {
  const asked: Asked = { text: tidy(question) };
  for (const [pattern, word, meaning] of PARTS) {
    const match = pattern.exec(asked.text);
    if (!match) continue;
    Object.assign(asked, meaning(match.slice(1)));
    asked.text = asked.text.replace(match[0], word);
    break;
  }
  for (const [pattern, which] of INNINGS) {
    if (!pattern.test(asked.text)) continue;
    asked.innings = which;
    asked.text = asked.text.replace(pattern, 'innings');
  }
  return asked;
}

export interface Found {
  answer: string;
  sources: Source[];
}

/** An answer without a model, or null when the question has even one word we do not know. */
export function quickAnswer(question: string, view: MatchView): Found | null {
  const asked = read(question);
  const players = playersIn(asked.text, view.squads);
  const [player] = players;
  // somebody else only counts when there is a word that was not the first player's
  const other = players.find((p) => [...p.heard].some((word) => !player!.heard.has(word)));
  const names = [player, other].flatMap((p) => p?.name ?? []);
  const isKnown = (word: string) =>
    KNOWN_WORDS.has(word) || player?.heard.has(word) || other?.heard.has(word);
  if (!asked.text.split(' ').every(isKnown)) return null;

  const wanted = player ? playerFact(asked, names, view) : matchFact(asked, view);
  if (!wanted) return null;
  const lookup = new Lookup(view);
  const answer = wanted(lookup);
  return answer === null ? null : { answer, sources: lookup.sources };
}

/** What is being asked about a player. The first one that fits wins. */
const PLAYER_FACTS: [RegExp, PlayerFact][] = [
  [/\bstrike rate\b/, 'strikeRate'],
  [/\beconom\w+\b/, 'economy'],
  [/\b(bowl\w*|wickets?|figures|conceded)\b/, 'bowling'],
  [/\bwhen\b.*\b(out|dismissed|fell|fall)\b/, 'whenOut'],
  [/\b(team|side|play for|playing for)\b/, 'team'],
  [/\b(runs?|scor\w+|bat\w*|out|dismissed|caught|fours?|six|sixes|boundar\w+|faced?)\b/, 'batting'],
];

function playerFact(asked: Asked, names: string[], view: MatchView): Say | null {
  const { text, over, overs, lastOvers, lastBalls } = asked;
  const has = (pattern: RegExp) => pattern.test(text);
  // "is Menon the top scorer?" is about whoever the top scorer is
  if (has(/^(is|was)\b.*\b(top|best|most|highest)\b/)) return matchFact(asked, view);
  // one part of a player's day is more than their line on the card can answer
  if (over ?? overs ?? lastOvers ?? lastBalls) return null;
  if (has(/\b(top|best|most|highest|partnerships?|stand|need\w*|will)\b/)) return null;

  const about = PLAYER_FACTS.find(([pattern]) => has(pattern))?.[1] ?? 'either';
  return names.length > 1 ? say.twoPlayers(names, about) : say.aboutPlayer(names[0]!, about);
}

/** The order matters: "required run rate" has to be tried before "run rate". */
function matchFact(asked: Asked, view: MatchView): Say | null {
  const { text, over, overs, lastOvers, lastBalls } = asked;
  const has = (pattern: RegExp) => pattern.test(text);

  // "first" only means something in "batted first": the first innings has been read already
  if (has(/\b(bat|bats|batted|batting|bowl|bowled|bowling) (first|second)\b/))
    return say.battedFirst;
  if (has(/\b(first|second)\b/)) return null;

  const isBowling = has(/\b(bowl\w*|wickets?|econom\w+)\b/);
  const team = Object.entries(TEAM_NAMES).find(([, name]) =>
    name.split(' ').some((word) => text.split(' ').includes(word.toLowerCase())),
  );
  let innings = asked.innings;
  if (team) {
    const [code, name] = team;
    const theirs = view.cards.find((c) => (isBowling ? c.bowlingTeam : c.battingTeam) === code);
    if (!theirs) return say.notYet(name, isBowling ? 'bowled' : 'batted');
    innings = theirs.innings;
  }

  const most = has(/\b(top|highest|leading|most|best|big|biggest|fastest|quickest|max\w*)\b/);
  const needs = has(/\b(needs?|needed|needing|requires)\b/);
  const aSix = has(/\b(six|sixes)\b/);
  const aFour = has(/\b(four|fours)\b/);

  if (overs ?? lastOvers) {
    if (needs || most) return null;
    return overs ? say.someOvers(overs.from, overs.to, innings) : say.lastOvers(lastOvers!);
  }
  if (lastBalls) return needs || most ? null : say.lastBalls(lastBalls);
  if (over !== undefined) return say.overSummary(over, innings);

  if (has(/\bproject\w+\b|\bfinal (score|total)\b|\bwill\b/)) return needs ? null : say.projection;
  if (has(/\b(summar\w+|recap|rundown|update|miss|missed|happening|going on)\b/))
    return say.summary;
  if (has(/\b(fifty|fifties|half (century|centuries))\b/)) return say.milestones(50, innings);
  if (has(/\b(hundreds?|century|centuries)\b/)) return say.milestones(100, innings);
  if (has(/\b(expensive|costliest)\b/)) {
    return say.record(has(/\bovers?\b/) ? 'biggestOver' : 'mostExpensive', innings);
  }
  if (has(/\beconom\w+\b/)) return say.record('bestEconomy', innings);
  if (has(/\bstrike rate\b/)) return say.record('strikeRate', innings);
  if (has(/\b(on strike|striker|facing)\b/)) return say.facing;

  if (most) {
    if (aSix) return say.record('sixes', innings);
    if (aFour) return say.record('fours', innings);
    if (has(/\b(boundar\w+|dots?|extras?)\b/)) return null;
    if (has(/\b(partnerships?|stand)\b/)) return say.record('biggestPartnership', innings);
    if (has(/\bover\b/)) return say.record('biggestOver', innings);
    if (isBowling) return say.bestBowler(innings);
    if (has(/\b(scor\w+|runs?|bat\w*)\b/)) return say.topScorer(innings);
    return null;
  }

  if (has(/\b(last|previous) (completed )?over\b/)) return say.lastOver;
  if (has(/\b(this|current|which|what) over\b/)) return say.thisOver;
  if (has(/\b(last|latest|previous) (ball|delivery)\b|\bjust happened\b/)) return say.lastBall;
  if (has(/\b(last|latest|previous) (six|four|boundary)\b/)) {
    return say.lastOf(aSix ? 'six' : aFour ? 'four' : 'boundary');
  }
  if (has(/\b(last|latest|previous) wicket\b|\bwho\b.*\bout\b/)) return say.lastWicket(innings);
  if (has(/\b(required|rrr)\b/) || (needs && has(/\b(per|an|a) over\b/))) return say.requiredRate;
  if (has(/\b(run ?rate|crr|rate)\b/)) return say.runRate(innings);
  if (has(/\bwickets?\b/) && has(/\b(left|hands?|remain\w*)\b/)) return say.wicketsLeft;
  if (needs || has(/\btarget\b/)) return say.chase;
  if (has(/\bdots?\b/)) return say.dots(innings);
  if (has(/\b(extras?|wides?|byes?|no balls?)\b/)) return say.extras(innings);
  if (aSix || aFour || has(/\bboundar\w+\b/))
    return has(/\bruns\b/) ? null : say.boundaries(innings);
  if (has(/\b(partnership|stand)\b/)) return has(/\b(last|previous)\b/) ? null : say.partnership;
  if (has(/\b(match|game|innings) (over|finished|ended)\b/)) return say.score(innings);
  if (has(/\b(overs?|balls?|deliveries)\b/) && has(/\b(left|remain\w*|more)\b/))
    return say.ballsLeft;
  if (has(/\bwho\b.*\b(taken|took|got|has)\b.*\bwickets\b/)) return say.bestBowler(innings);
  if (has(/\bwho\b.*\b(scored|made)\b/)) return say.topScorer(innings);
  if (has(/\b(which|what) (team|side)\b|\b(teams|sides)\b|\bplaying\b/)) return say.sides;
  if (has(/\b(score\w*|total|wickets?|runs|winning|won|win)\b/)) return say.score(innings);
  if (has(/\bwho\b.*\b(bat\w*|crease)\b/)) return say.atTheCrease;
  if (has(/\bwho\b.*\bbowl\w*\b/)) return say.bowlingNow;
  if (has(/\bchas\w+\b/)) return say.chase;
  return null;
}
