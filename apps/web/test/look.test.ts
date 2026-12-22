import { describe, expect, it } from 'vitest';
import { coloursOf } from '../lib/teams';

/** WCAG contrast between two hex colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((at) => {
      const part = parseInt(hex.slice(at, at + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

describe('team colours', () => {
  it.each(['PAN', 'HAW', 'DEL', 'SUM'])('%s can be read everywhere it is used', (code) => {
    const { field, accent, onAccent } = coloursOf(code);
    expect(contrast('#ffffff', field)).toBeGreaterThan(7);
    expect(contrast(accent, field)).toBeGreaterThan(4.5);
    expect(contrast(onAccent, accent)).toBeGreaterThan(4.5);
  });
});
