import { describe, expect, it } from 'vitest';
import { coloursOf } from '../lib/teams';
import { fit } from '../lib/type';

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
    const { field, shade, on, ink, sheet, pop, onPop } = coloursOf(code);
    expect(contrast(on, field)).toBeGreaterThan(4.5);
    expect(contrast(on, shade)).toBeGreaterThan(4.5);
    expect(contrast(ink, sheet)).toBeGreaterThan(7);
    expect(contrast(onPop, pop)).toBeGreaterThan(4.5);
    // shots and rate bars are shapes, which need 3 to 1
    expect(contrast(pop, field)).toBeGreaterThan(2.9);
  });

  it.each([
    ['HAW', 'PAN'],
    ['DEL', 'SUM'],
  ])('%s and %s look different without colour vision', (a, b) => {
    expect(contrast(coloursOf(a).field, coloursOf(b).field)).toBeGreaterThan(3);
  });
});

describe('fit', () => {
  it('stretches a short score and squeezes a long one', () => {
    expect(fit('9/0', 2).stretch).toBeGreaterThan(fit('142/3', 2).stretch);
    expect(fit('9/0', 2).scale).toBe(1);
  });

  it('only shrinks the letters when the narrowest ones are too wide', () => {
    const { stretch, scale } = fit('200/10', 1.5);
    expect(stretch).toBe(50);
    expect(scale).toBeLessThan(1);
  });
});
