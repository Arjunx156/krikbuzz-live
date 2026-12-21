import { describe, expect, it } from 'vitest';
import { buildScore, describeResult, howOut } from '../src';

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

describe('howOut', () => {
  const out = (kind: Parameters<typeof howOut>[0]['kind'], fielder: string | null = null) =>
    howOut({ kind, playerOut: 'Ravi Menon', fielder }, 'Dev Ranade');

  it('uses the scorer shorthand', () => {
    expect(out('bowled')).toBe('b Dev Ranade');
    expect(out('lbw')).toBe('lbw b Dev Ranade');
    expect(out('caught', 'Joel Colaco')).toBe('c Joel Colaco b Dev Ranade');
    expect(out('caught', 'Dev Ranade')).toBe('c & b Dev Ranade');
    expect(out('stumped', 'Joel Colaco')).toBe('st Joel Colaco b Dev Ranade');
    expect(out('runout', 'Neel Vaswani')).toBe('run out (Neel Vaswani)');
  });
});
