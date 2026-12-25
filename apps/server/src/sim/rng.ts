export type Rng = () => number;

/** mulberry32: a tiny seeded generator, so the same seed always bowls the same match. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
}

/** Picks one item, the heavier ones more often. Weights need not sum to 1. */
export function pickBy<T>(rng: Rng, items: readonly T[], weightOf: (item: T) => number): T {
  let roll = rng() * items.reduce((sum, item) => sum + weightOf(item), 0);
  for (const item of items) {
    roll -= weightOf(item);
    if (roll < 0) return item;
  }
  // float dust can leave roll at exactly 0 after the last subtraction
  return items[items.length - 1]!;
}

export function pickWeighted<K extends string>(rng: Rng, weights: Readonly<Record<K, number>>): K {
  return pickBy(rng, Object.entries(weights) as [K, number][], ([, weight]) => weight)[0];
}
