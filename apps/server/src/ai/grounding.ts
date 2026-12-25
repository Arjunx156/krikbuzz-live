// How the AI is stopped from inventing statistics. A prompt can ask nicely; this checks. Every
// number and every player in a model's text must be in the data the text was written from.

const WORDS: Record<string, number> = {
  zero: 0,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  century: 100,
};

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** In "a six", "for four", "no six" and "two sixes" the last word is a shot, not an amount. */
const SHOTS = /\b(a|an|the|no|one|1|another|for|that|this) (four|six)\b|\b(fours|sixes)\b/g;

const digitsIn = (text: string) => [...text.matchAll(/\d+(?:\.\d+)?/g)].map(([n]) => Number(n));

/** Numbers in a sentence, as digits or as words. "One" is left out: it is mostly a pronoun. */
export function numbersInText(text: string): number[] {
  const words = text
    .toLowerCase()
    .replace(SHOTS, ' ')
    .split(/[^a-z]+/);
  return [...digitsIn(text), ...words.flatMap((word) => WORDS[word] ?? [])];
}

/** Every number anywhere in some JSON, including inside strings such as "141/3" and "15.3". */
export function numbersInData(data: unknown, found = new Set<number>()): Set<number> {
  if (typeof data === 'number') found.add(data);
  else if (typeof data === 'string') {
    // digits only: a word here is the name of something, such as the event "four"
    for (const n of digitsIn(data)) found.add(n);
  } else if (data !== null && typeof data === 'object') {
    for (const value of Object.values(data)) numbersInData(value, found);
  }
  return found;
}

/** The numbers in the text that the data does not have. Rounding to 1 or 2 decimals is fine. */
export function unknownNumbers(text: string, data: unknown): number[] {
  const known = [...numbersInData(data)];
  const isKnown = (n: number) =>
    known.some((k) => k === n || round(k, 1) === n || round(k, 2) === n);
  return numbersInText(text).filter((n) => !isKnown(n));
}

/** Players named in the text who are not in the data. `everyone` is both full squads. */
export function unknownPlayers(text: string, data: unknown, everyone: string[]): string[] {
  const source = JSON.stringify(data);
  return everyone.filter((name) => {
    const surname = name.slice(name.lastIndexOf(' ') + 1);
    return new RegExp(`\\b${surname}\\b`).test(text) && !source.includes(surname);
  });
}

/** A letter or a digit from another alphabet. The two checks above cannot read those. */
const UNREADABLE = /(?![\p{Script=Latin}0-9])[\p{L}\p{Nd}]/u;

export function isGrounded(text: string, data: unknown, everyone: string[]): boolean {
  return (
    !UNREADABLE.test(text) &&
    unknownNumbers(text, data).length === 0 &&
    unknownPlayers(text, data, everyone).length === 0
  );
}
