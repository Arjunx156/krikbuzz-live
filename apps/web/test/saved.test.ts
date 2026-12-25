import type { MatchSummary } from '@krikbuzz/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepSaved, savedMatch } from '../lib/saved';
import { createMatchStore } from '../lib/store';
import { innings, runs } from './balls';

const balls = innings(Array.from({ length: 14 }, () => runs(1)));
const snapshot = {
  match: { id: 'demo' } as MatchSummary,
  squads: { HAW: ['Asha', 'Bela'] },
  balls: balls.slice(0, 4),
  highlights: [{ instance: 1, innings: 1 as const, highlights: ['One line'] }],
};
let page: EventTarget & { hidden: boolean };
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
});
afterEach(() => vi.unstubAllGlobals());
const savedBalls = () => savedMatch('demo')?.balls.length;

it('keeps the match after every over, and gives the same match back', () => {
  const store = createMatchStore(snapshot);
  keepSaved('demo', store);
  store.getState().addBalls([balls[4]!]);
  expect(savedBalls()).toBeUndefined(); // the over is still on
  store.getState().addBalls([balls[5]!, balls[6]!]);
  expect(savedMatch('demo')).toEqual({ ...snapshot, balls: balls.slice(0, 7) });
});

it('keeps it when the page is put away, and when it is closed', () => {
  const store = createMatchStore(snapshot);
  const stop = keepSaved('demo', store);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(savedBalls()).toBe(4);
  store.getState().addBalls([balls[4]!]);
  stop();
  expect(savedBalls()).toBe(5);
});

it('has nothing when there is nothing, or when storage is blocked', () => {
  const stop = keepSaved('demo', createMatchStore(null));
  stop();
  expect(savedMatch('demo')).toBeNull();
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  expect(savedMatch('demo')).toBeNull();
});
