import { describe, expect, it } from 'vitest';
import { isGrounded, numbersInText, unknownNumbers } from '../src/ai/grounding';

const data = {
  name: 'Ravi Menon',
  bowler: 'Dev Ranade',
  runs: 48,
  balls: 31,
  strikeRate: 154.84,
  runRate: 9.1,
  score: '141/3',
  overs: '15.3',
  sixes: 2,
  dots: 0,
};
const everyone = ['Ravi Menon', 'Dev Ranade', 'Kabir Luthra', 'Imran Qazi'];

describe('numbers the data has', () => {
  it.each([
    'Ravi Menon has 48.',
    'Ravi Menon has 48 off 31 balls.',
    'He is on 48 (31), with 2 sixes.',
    'Two sixes so far.',
    'He hit a six, then went for four.',
    'The run rate is 9.1.',
    'The run rate is 9.10.',
    'They are 141/3.',
    'They are 141 for 3 after 15.3 overs.',
    'His strike rate is 154.8.',
    'His strike rate is 154.84.',
    'Three wickets down.',
    'Zero dots.',
    'No numbers at all in this one.',
    'One of the best shots today.',
  ])('allows "%s"', (text) => {
    expect(unknownNumbers(text, data)).toEqual([]);
  });
});

describe('numbers the data does not have', () => {
  it.each([
    ['Ravi Menon has 49.', [49]],
    ['Ravi Menon has 48 off 30 balls.', [30]],
    ['He averages 52.4 this year.', [52.4]],
    ['Five sixes so far.', [5]],
    ['A half century for Menon, his fifty up.', [100, 50]],
    ['They need 35 off 27.', [35, 27]],
    ['The run rate is 9.2.', [9.2]],
    ['The run rate is about 9.', [9]],
    ['They are 141/4.', [4]],
    ['After 15.4 overs.', [15.4]],
    ['His strike rate is 155.', [155]],
    ['Twenty overs to go.', [20]],
    ['100% timing.', [100]],
    ['Another six, 18 runs from the over.', [18]],
    ['Six dot balls.', [6]],
    ['Forty-eight from Menon.', [40, 8]],
    ['Seven dots in a row.', [7]],
  ])('catches "%s"', (text, unknown) => {
    expect(unknownNumbers(text, data)).toEqual(unknown);
  });
});

it('counts amounts, not shots, and leaves "one" alone', () => {
  expect(numbersInText('two fours and 1 six, and that one went for four')).toEqual([1, 2]);
  expect(numbersInText('they need six from four balls')).toEqual([6, 4]);
});

describe('players', () => {
  it('allows the ones in the data, by surname too', () => {
    expect(isGrounded('Ranade to Menon, who has 48.', data, everyone)).toBe(true);
  });

  it('catches one who is playing but is not in this data', () => {
    expect(isGrounded('Luthra has 48.', data, everyone)).toBe(false);
  });

  it('does not take part of a word for a name', () => {
    expect(isGrounded('What a phenomenon, 48 already.', data, ['Phe Nomenon'])).toBe(true);
  });
});
