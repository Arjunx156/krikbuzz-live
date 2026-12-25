import { describe, expect, it } from 'vitest';
import { buildScore, describeResult, howOut, howOutInWords } from '../src';

describe('describeResult', () => {
  const chase = (runs: number, wickets: number) =>
    describeResult(buildScore(runs, wickets, 120, 151), 'PAN', 'HAW');

  it('names the winner and the margin', () => {
    expect(chase(151, 4)).toBe('PAN won by 6 wickets');
    expect(chase(154, 9)).toBe('PAN won by 1 wicket');
    expect(chase(138, 10)).toBe('HAW won by 12 runs');
    expect(chase(149, 8)).toBe('HAW won by 1 run');
    expect(chase(150, 8)).toBe('Match tied');
  });
});

describe('a wicket, as a scorer writes it and in words', () => {
  it.each([
    ['bowled', null, 'b Dev Ranade', 'bowled by Dev Ranade'],
    ['lbw', null, 'lbw b Dev Ranade', 'lbw to Dev Ranade'],
    [
      'caught',
      'Joel Colaco',
      'c Joel Colaco b Dev Ranade',
      'caught by Joel Colaco, bowled by Dev Ranade',
    ],
    ['caught', 'Dev Ranade', 'c & b Dev Ranade', 'caught and bowled by Dev Ranade'],
    [
      'stumped',
      'Joel Colaco',
      'st Joel Colaco b Dev Ranade',
      'stumped by Joel Colaco, bowled by Dev Ranade',
    ],
    ['runout', 'Neel Vaswani', 'run out (Neel Vaswani)', 'run out by Neel Vaswani'],
  ] as const)('%s, fielder %s', (kind, fielder, short, words) => {
    const wicket = { kind, playerOut: 'Ravi Menon', fielder };
    expect(howOut(wicket, 'Dev Ranade')).toBe(short);
    expect(howOutInWords(wicket, 'Dev Ranade')).toBe(words);
  });
});
