import { describe, expect, it } from 'vitest';
import { questionsFor } from '../lib/questions';
import { createMatchStore } from '../lib/store';
import { bowled, dot, innings, runs } from './balls';

/** The questions after these balls. Asha bats at one end, Bela at the other. */
function after(...play: Parameters<typeof innings>) {
  const store = createMatchStore(null);
  store.getState().addBalls(innings(...play));
  return questionsFor(store.getState());
}

describe('questionsFor', () => {
  it('has nothing to suggest before the first ball', () => {
    expect(questionsFor(createMatchStore(null).getState())).toEqual([]);
  });

  it('is about where the first innings is going, and about the set batter', () => {
    const questions = after([runs(4), dot]);
    expect(questions[0]).toBe('What is the projected score?');
    expect(questions).toContain('How is Asha doing?');
    expect(questions.some((question) => question.includes('get out'))).toBe(false);
  });

  it('is about the runs still needed in a chase, and about the last wicket', () => {
    const questions = after([runs(4), bowled('Asha')], { number: 2, target: 100 });
    expect(questions.slice(0, 2)).toEqual(['How many do they need?', 'How did Asha get out?']);
  });

  it('stays the same from ball to ball, so nothing moves under a thumb', () => {
    const before = after([runs(4), dot]);
    expect(after([runs(4), dot, dot, runs(2)])).toEqual(before);
  });
});
