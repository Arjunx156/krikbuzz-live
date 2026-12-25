/** A player somebody asked about, and the words of the question that meant them. */
export interface Named {
  name: string;
  heard: Set<string>;
}

/** Finds the players in a question from part of a name, allowing a typo or two. Best match first. */
export function playersIn(text: string, squads: string[]): Named[] {
  const words = text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2);
  const found = squads.flatMap((name) => {
    // a surname says more than a first name, and an exact match more than a close one
    const [first = '', last = ''] = name.toLowerCase().split(' ');
    const heard = new Set(words.filter((word) => closeness(word, first) + closeness(word, last)));
    const best = (part: string) => Math.max(0, ...words.map((word) => closeness(word, part)));
    const score = best(last) * 2 + best(first);
    return score > 0 ? [{ name, heard, score }] : [];
  });
  return found.sort((a, b) => b.score - a.score);
}

export const findPlayer = (text: string, squads: string[]): string | null =>
  playersIn(text, squads)[0]?.name ?? null;

/** 2 for the same word, 1 for nearly the same, 0 for another word. */
function closeness(word: string, part: string): number {
  if (word === part) return 2;
  const typos = part.length > 6 ? 2 : 1;
  return word.length > 4 && editDistance(word, part) <= typos ? 1 : 0;
}

/** Letters to add, drop or change to turn one word into the other. */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swap = row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(swap, row[j]! + 1, next[j - 1]! + 1));
    }
    row = next;
  }
  return row[b.length]!;
}
