/** Everything here maps 0..1 to 0..1, except the ones that overshoot on purpose. */

export const clamp = (k: number, low = 0, high = 1): number => Math.min(high, Math.max(low, k));

/** How far through [from, to] the time t is, held at the ends. */
export const progress = (t: number, from: number, to: number): number =>
  clamp((t - from) / (to - from));

/** Fast start, soft landing. Things arriving. */
export const easeOut = (k: number): number => 1 - (1 - k) ** 3;

/** Slow start. Things leaving, or winding up. */
export const easeIn = (k: number): number => k ** 3;

/** Slow at both ends. Camera moves. */
export const easeInOut = (k: number): number => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

/** Goes past the target and settles back. */
export const overshoot = (k: number, by = 1.7): number =>
  1 + (by + 1) * (k - 1) ** 3 + by * (k - 1) ** 2;

/** The same "random" number for the same input, so a replay looks like the original. */
export function noise(seed: number): number {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}
