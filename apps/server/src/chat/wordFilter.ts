import { ANYWHERE, INSULTS, PHRASES, WHOLE_WORDS } from './wordFilter.data';

// The first of the two moderation layers. It is instant, free and works when no AI does, so the
// obvious abuse never depends on a model answering.

const LOOKALIKES: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  $: 's',
  '5': 's',
  '7': 't',
};

const wholeWords = new Set(WHOLE_WORDS);
// "you are a bit useless", "ur so dumb", "you stupid"
const AT_SOMEBODY = new RegExp(
  `\\b(you|u|your|ur|youre)( (guys|all|people))?( (are|r|re))?( (a|an|the|so|such|just|really|very|all|bit|total|complete|fucking|bloody))* (${INSULTS})s?\\b`,
);

/** "F.u.c.k", "fuuuck" and "$h!t" all come out as plain words. */
export function normalise(text: string): string {
  const letters = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/!+(?!\S)/g, '') // "what a shot!" is not "shoti"
    .replace(/\S*[a-z]\S*/g, (word) => word.replace(/[@4310!$57]/g, (c) => LOOKALIKES[c]!))
    .replace(/['’`]/g, '');
  const words = letters.replace(/[^a-z*]+/g, ' ').trim();
  // single letters in a row are one word that has been spaced out
  return words.replace(/\b[a-z](?: [a-z]\b)+/g, (run) => run.replaceAll(' ', ''));
}

/** True for slurs, abuse, threats and insults aimed at a person, in English or Hinglish. */
export function isAbusive(text: string): boolean {
  const clean = normalise(text);
  if (PHRASES.some((phrase) => phrase.test(clean)) || AT_SOMEBODY.test(clean)) return true;
  return clean.split(' ').some(isBadWord);
}

function isBadWord(word: string): boolean {
  if (word.includes('*')) return isMasked(word);
  // three or more of a letter is never normal spelling: "fuuuck" could be "fuck" or "fuuck"
  const spellings = [word.replace(/(.)\1{2,}/g, '$1'), word.replace(/(.)\1{2,}/g, '$1$1')];
  return spellings.some(
    (spelling) =>
      ANYWHERE.some((bad) => spelling.includes(bad)) ||
      wholeWords.has(spelling) ||
      wholeWords.has(spelling.replace(/(e?s)$/, '')),
  );
}

/** "f**k" and "sh*t": the stars can stand for any letters. */
function isMasked(word: string): boolean {
  if (!/[a-z]/.test(word)) return false;
  const pattern = new RegExp(`^${word.replaceAll('*', '[a-z]')}$`);
  return [...ANYWHERE, ...WHOLE_WORDS].some((bad) => bad.length > 3 && pattern.test(bad));
}

/** Endings that are also English words, such as .in, only count when a path follows. */
export const hasLink = (text: string): boolean =>
  /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|xyz|gg|ly|app|dev|link|shop|site|online)\b|\b[a-z0-9-]+\.(in|me|co|tv)\//i.test(
    text,
  );
