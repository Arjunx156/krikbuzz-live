import type { BallFacts } from './ballFacts';
import { isGrounded } from './grounding';

// A line can be wrong without a wrong number in it: "62 all out" at 62 for no wicket. So words that
// claim something are checked as well, each against the one fact that can back it up.

const MAX_LENGTH = 160;

const CLAIMS: readonly [says: RegExp, isTrue: (facts: BallFacts) => boolean][] = [
  [/\b(a|the|another|for|big|huge|massive) six\b|\bsix[.!]|\bmaximum\b/i, (f) => f.offTheBat === 6],
  [/\b(a|the|another|for) four\b|\bfour[.!]/i, (f) => f.offTheBat === 4],
  [/\b(boundary|rope)\b/i, (f) => f.offTheBat >= 3 || f.runs >= 4],
  [/\b(no run|dot ball)\b/i, (f) => f.runs === 0],
  [/\bwide\b/i, (f) => f.what === 'wide'],
  [/\bno-ball\b/i, (f) => f.what === 'no-ball'],
  [/\bbyes?\b/i, (f) => f.what.endsWith('bye')],
  [/\bfree hit\b/i, (f) => f.freeHit === true || f.what === 'no-ball'],
  [/\b(is|has to) (out|go)\b|\bdismiss|\bdeparts?\b|(?<!mid-)\bwicket\b/i, (f) => !!f.out],
  [/\b(caught|catch|catches)\b/i, (f) => f.out?.how.startsWith('caught') === true],
  [/\b(lbw|leg before)\b/i, (f) => f.out?.how === 'lbw'],
  [/\bstump(ed|ing)\b/i, (f) => f.out?.how === 'stumped'],
  [/\brun[- ]out\b/i, (f) => f.out?.how === 'run out'],
  [/\b(half-?century|fifty)\b/i, (f) => f.milestone === 50],
  [/\b(century|hundred)\b/i, (f) => f.milestone === 100],
  [/\bmaiden\b/i, (f) => f.overEnds?.maiden === true],
  [/\ball out\b/i, (f) => f.inningsEnds === 'all out'],
  [/\b(win|wins|won|victory|seal|seals)\b/i, (f) => f.matchResult !== undefined],
];

/** What a ball's data says nothing about: feats, history, the crowd, and how it was bowled. */
const NOT_IN_THE_DATA =
  /\b(hat-?tricks?|in a row|consecutive|successive|back[- ]to[- ]back|record|career|season|tournament|debut|partnership|crowd|stands|fans|stadium|weather|rain|pitch|yorker|bouncer|full toss|googly|length|seam\w*|spin\w*|slower|(late|reverse) swing|dropped|misfield\w*|overthrows?|div(e|es|ed|ing)|umpire|review|helmet|gloves)\b/i;

const PLACES =
  /\b(covers?|mid-?wicket|mid-?on|mid-?off|long-?on|long-?off|third man|fine leg|square leg|point|gully|slips?|straight|the keeper)\b/gi;
const plain = (place: string) => place.toLowerCase().replace(/-|s$/g, '');

/** A name in the middle of a sentence. At the start any word has a capital, so those are left. */
const NAMES = /(?<=[a-z,;:] )[A-Z][a-z]+/g;

/** What the row beside a line already says. A line has to have a few words that are not here. */
const ON_THE_ROW = new Set(
  `a an and at ball balls behind bowled bowls by caught delivery dot for four from gets gives goes
  has hits in is it lbw leg no of off on one out run runs scores single six stumped takes that the
  their they this three to two was wicket wide with`.split(/\s+/),
);
const NEW_WORDS = 3;

/** True if everything in a line can be read off the facts of its ball. */
export function isFair(text: string, facts: BallFacts, squads: string[]): boolean {
  // the id says which ball a line is for. It is not a fact, so its digits prove nothing
  const known = { ...facts, id: null };
  const everything = JSON.stringify(known);
  const went = plain(facts.went ?? '');
  return (
    text.length <= MAX_LENGTH &&
    !NOT_IN_THE_DATA.test(text) &&
    CLAIMS.every(([says, isTrue]) => !says.test(text) || isTrue(facts)) &&
    [...text.matchAll(PLACES)].every(([place]) => went.includes(plain(place))) &&
    [...text.matchAll(NAMES)].every(([name]) => everything.includes(name)) &&
    isGrounded(text, known, squads)
  );
}

/** "Luthra is caught by Wadkar" is true and useless, because the row beside it says the same. */
export function addsSomething(text: string, { batter, bowler, out }: BallFacts): boolean {
  const names = [batter, bowler, out?.player, out?.fielder].map((name) => name?.toLowerCase());
  const words = text.toLowerCase().match(/[a-z][a-z-]*/g) ?? [];
  const fresh = words.filter((word) => !ON_THE_ROW.has(word) && !names.includes(word));
  return fresh.length >= NEW_WORDS;
}
