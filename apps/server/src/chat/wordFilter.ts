import {
  ANYWHERE,
  DESI_INSULTS,
  INSULTS,
  OTHER_SCRIPTS,
  PHRASES,
  SHORT_FORMS,
  WHOLE_WORDS,
} from './wordFilter.data';

// The first of the two moderation layers. It is instant, free and works when no AI does, so the
// obvious abuse never depends on a model answering. First every disguise comes off, then what is
// left is looked up.

/** Cyrillic, Greek and Armenian letters that look just like ours. */
const LETTERS = pairUp('аеорсухіѕјкмтвнԁαοερικυμντսո', 'aeopcyxisjkmtbhdaoepikuuvtun');
/** Signs and digits people type for a letter, as in "$h1t". */
const SIGNS = pairUp('@43€1!|0$578', 'aaeeiiiosstb');

function pairUp(from: string, to: string): Map<string, string> {
  return new Map([...from].map((char, i) => [char, to[i]!]));
}

/** "Ｆ.u.c.k", "fuсk" with a Cyrillic letter, "phuck" and "$h!t" all come out as plain words. */
export function normalise(text: string): string {
  const letters = text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase()
    .replace(/[^\x20-\x7e]/g, (char) => LETTERS.get(char) ?? char)
    .replace(/!+(?!\S)/g, '') // "what a shot!" is not "shoti"
    .replace(/\S*[a-z]\S*/g, (word) => word.replace(/[^a-z]/g, (sign) => SIGNS.get(sign) ?? sign))
    .replace(/['’‘`´ʼ]/g, '');
  const words = letters.replace(/[^a-z*]+/g, ' ').trim();
  return (
    words
      // single letters in a row are one word that has been spaced out
      .replace(/\b[a-z](?: [a-z]\b)+/g, (run) => run.replaceAll(' ', ''))
      .replace(/\bph/g, 'f')
      .replace(/(?<=[b-df-hj-np-tw-z])v(?=[b-df-hj-np-tw-z])/g, 'u')
  );
}

/** Every letter once: "fuuckk" and "fuck" are the same word. */
const squeeze = (word: string) => word.replace(/(.)\1+/g, '$1');

const anywhere = ANYWHERE.map(squeeze);
const wholeWords = new Set(WHOLE_WORDS);
const allWords = [...ANYWHERE, ...WHOLE_WORDS];
/** From five letters on, a word with a letter too many is still that word: "idioot". */
const squeezed = new Map(
  WHOLE_WORDS.filter((bad) => bad.length > 4 || bad === 'shit').map((bad) => [squeeze(bad), bad]),
);
/** Long enough that two clean words never make one by accident. */
const longWords = new Set(allWords.filter((bad) => bad.length > 5 || bad === 'fuck'));

const fillers = 'a|an|the|so|such|just|really|very|all|bit|total|complete|absolute|fucking|bloody';
// "you are a bit useless", "ur so dumb", "you stupid"
const AT_SOMEBODY = new RegExp(
  `\\b(you|u|your|ur|youre)( (guys|all|people))?( (are|r|re))?( (${fillers}))* (${INSULTS})s?\\b`,
);
// "tu gadha hai", "tum sab nikamme"
const AT_SOMEBODY_DESI = new RegExp(
  `\\b(tu|tum|aap|tera|teri)( (sab|log|toh|to|hi|bhi|bada|ek|kitna|bahut))* (${DESI_INSULTS})\\b`,
);
const short = new RegExp(`\\b(${SHORT_FORMS.join('|')})\\b`);
const otherScripts = new RegExp(`(?<!\\p{L}|\\p{M})(${OTHER_SCRIPTS.join('|')})`, 'u');

/** True for slurs, abuse, threats and insults aimed at a person, in English or an Indian language. */
export const isAbusive = (text: string): boolean =>
  short.test(text.toLowerCase()) || isAbusiveName(text);

/** The same without the short forms: "M C" and "B C" are ordinary initials. */
export function isAbusiveName(text: string): boolean {
  const clean = normalise(text);
  if (PHRASES.some((phrase) => phrase.test(clean))) return true;
  if (AT_SOMEBODY.test(clean) || AT_SOMEBODY_DESI.test(clean)) return true;
  if (otherScripts.test(withoutDots(text))) return true;
  const words = clean.split(' ');
  return words.some(isBadWord) || words.some((_, i) => isSplitUp(words, i));
}

/** Hindi can be typed with or without the dot that changes a letter, and with two nasal signs. */
const withoutDots = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\u093C|[\u200B-\u200D]/g, '')
    .replaceAll('\u0901', '\u0902')
    .normalize('NFC');

function isBadWord(word: string): boolean {
  if (word.includes('*')) return isMasked(word);
  const once = squeeze(word);
  if (anywhere.some((bad) => once.includes(bad))) return true;
  // an equal length keeps Niger, the country, out of it
  if (word.length >= (squeezed.get(once)?.length ?? Infinity)) return true;
  const singular = word.replace(/(e?s)$/, '');
  if (wholeWords.has(word) || wholeWords.has(singular)) return true;
  // three or more of a letter is never normal spelling, so "asssss" is one word too
  if (/(.)\1{2}/.test(word) && wholeWords.has(word.replace(/(.)\1{2,}/g, '$1$1'))) return true;
  const backwards = [...word].reverse().join('');
  return word.length > 3 && allWords.includes(backwards);
}

/** "chu tiya" and "ass hole": this word and the next one or two make a bad one together. */
const isSplitUp = (words: string[], i: number): boolean =>
  longWords.has(words.slice(i, i + 2).join('')) || longWords.has(words.slice(i, i + 3).join(''));

/** "f**k" and "sh*t": the stars can stand for any letters. In "*or*" they only make it bold. */
function isMasked(word: string): boolean {
  if (!/^[a-z]/.test(word)) return false;
  const pattern = new RegExp(`^${word.replaceAll('*', '[a-z]')}$`);
  return allWords.some((bad) => bad.length > 3 && pattern.test(bad));
}

const LINK = new RegExp(
  [
    'https?://|www\\.',
    '\\b[a-z0-9-]+\\.(com|net|org|io|xyz|gg|ly|app|dev|link|shop|site|online|bet|club|live)\\b',
    // endings that are also English words only count when a path follows
    '\\b[a-z0-9-]+\\.(in|me|co|tv)/',
  ].join('|'),
  'i',
);
/** "98765 43210", "+91-9876543210" and "987 654 3210", but not a row of scores. */
const PHONE = /(?<![\d.])(\+?\d{1,3}[ -]?)?(\d{5}[ -]?\d{5}|\d{3}[ -]\d{3}[ -]\d{4})(?!\d)/;
const ACCOUNT =
  /\b(telegram|whats ?app|insta(gram)?|snap(chat)?|discord)\b.*(@\w|\bgroup\b|\bdm\b|\d{5})/i;

/** Links, phone numbers and accounts to write to: what adverts need and fans do not. */
export function isAdvert(text: string): boolean {
  // "bets dot com" and "bets . com"
  const joined = text
    .normalize('NFKC')
    .replace(/\s*(\(dot\)|\bdot\b|(?<=\w)\s\.)\s*(?=com|net|org|in\b)/gi, '.');
  return LINK.test(joined) || PHONE.test(joined) || ACCOUNT.test(joined);
}
