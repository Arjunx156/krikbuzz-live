import type { MatchSummary, Prediction } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { createMatchStore, scorelineOf } from '../lib/store';
import { bowled, dot, innings, runs, wide } from './balls';

describe('match store', () => {
  it('counts a ball once, however often it arrives', () => {
    const store = createMatchStore(null);
    const balls = innings([runs(4), runs(1), wide]);
    store.getState().addBalls(balls);
    store.getState().addBalls(balls.slice(1));
    expect(store.getState().balls.map((b) => b.seq)).toEqual([1, 2, 3]);
    expect(store.getState().cards[0]).toMatchObject({ runs: 6, legalBalls: 2 });
  });

  it('builds a card that agrees with the score on the ball', () => {
    const store = createMatchStore(null);
    const balls = innings([runs(6), dot, bowled(), wide, runs(3)]);
    store.getState().addBalls(balls);
    const [card] = store.getState().cards;
    const { score } = balls.at(-1)!;
    expect(card).toMatchObject({ runs: score.runs, wickets: score.wickets });
    expect(card!.legalBalls).toBe(score.legalBalls);
  });

  it('keeps both innings and drops the old match when a new one starts', () => {
    const store = createMatchStore(null);
    store.getState().addBalls(innings([runs(4)]));
    store.getState().addBalls(innings([runs(1)], { firstSeq: 2, number: 2, target: 5 }));
    expect(store.getState().cards.map((c) => c.innings)).toEqual([1, 2]);
    store.getState().addBalls(innings([runs(6)], { firstSeq: 3, instance: 2 }));
    expect(store.getState().cards).toHaveLength(1);
    expect(store.getState().cards[0]).toMatchObject({ instance: 2, runs: 6 });
    // the feed still shows the end of the last match
    expect(store.getState().balls).toHaveLength(3);
  });

  it('never changes a card that a component is already holding', () => {
    const store = createMatchStore(null);
    const [first, second] = innings([runs(4), runs(6)]);
    store.getState().addBalls([first!]);
    const held = store.getState().cards[0]!;
    store.getState().addBalls([second!]);
    expect(held.runs).toBe(4);
    expect(store.getState().cards[0]!.runs).toBe(10);
  });

  it('shows the server summary until a ball arrives', () => {
    const [ball] = innings([runs(4)]);
    const summary = {
      battingTeam: 'HAW',
      teams: { a: 'PAN', b: 'HAW' },
      innings: 1,
      score: { runs: 99 },
    } as MatchSummary;
    const store = createMatchStore({ match: summary, balls: [], highlights: [] });
    expect(scorelineOf(store.getState())).toMatchObject({
      batting: 'HAW',
      bowling: 'PAN',
      score: { runs: 99 },
    });
    store.getState().addBalls([ball!]);
    expect(scorelineOf(store.getState())!.score.runs).toBe(4);
  });

  it('adds commentary to its ball when it arrives, and to no other', () => {
    const store = createMatchStore(null);
    store.getState().addBalls(innings([runs(4), dot]));
    store.getState().addCommentary(1, 'Cracked away.', 'llm');
    expect(store.getState().balls.map((ball) => [ball.commentary, ball.commentarySource])).toEqual([
      ['Cracked away.', 'llm'],
      [null, null],
    ]);
  });

  it('gives a prediction its points when its over ends', () => {
    const store = createMatchStore(null);
    const call = { id: 1, matchId: 'demo', instance: 1, innings: 1 as const, createdAt: '' };
    store.getState().setMine([
      { ...call, over: 3, bucket: '6-10', points: null },
      { ...call, id: 2, over: 4, bucket: '6-10', points: null },
    ]);
    store.getState().settleOver({ instance: 1, innings: 1, over: 3 }, 12);
    expect(store.getState().mine.map((p) => p.points)).toEqual([3, null]);
  });

  it('keeps a call that was made while the list of calls was on its way', () => {
    const store = createMatchStore(null);
    const ids = () => store.getState().mine.map(({ id }) => id);
    store.getState().addMine({ id: 8 } as Prediction);
    store.getState().setMine([]);
    expect(ids()).toEqual([8]);
    store.getState().addMine({ id: 9 } as Prediction);
    store.getState().setMine([{ id: 8 }, { id: 7 }] as Prediction[]);
    expect(ids()).toEqual([9, 8, 7]);
    store.getState().forgetMine();
    expect(ids()).toEqual([]);
  });

  it('lets go of what a fan picked when a new innings starts', () => {
    const store = createMatchStore(null);
    const { addBalls, setFocus } = store.getState();
    addBalls(innings([runs(4)]));
    setFocus({ over: 0 });
    addBalls(innings([runs(4), runs(1)]));
    expect(store.getState().focus).toEqual({ over: 0 });
    addBalls(innings([dot], { firstSeq: 3, number: 2, target: 6 }));
    expect(store.getState().focus).toBeNull();
  });

  it('keeps chat in order and each message once', () => {
    const store = createMatchStore(null);
    const message = (id: number) => ({ id, userId: 'u', name: 'Asha', text: 'Hi', createdAt: '' });
    store.getState().addChat([message(3)]);
    store.getState().addChat([message(1), message(2), message(3)]);
    expect(store.getState().chat!.map((m) => m.id)).toEqual([1, 2, 3]);
  });
});
