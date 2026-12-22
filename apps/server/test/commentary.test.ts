import { totalRuns, type Ball } from '@krikbuzz/shared';
import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Commentator, factsAbout, isFair } from '../src/ai/commentary';
import { isGrounded } from '../src/ai/grounding';
import { Highlights } from '../src/ai/highlights';
import { phraseFor } from '../src/ai/phrases';
import { viewOf } from '../src/ai/tools';
import type { Store } from '../src/db/queries';
import { Metrics } from '../src/metrics/metrics';
import type { Hub } from '../src/realtime/hub';
import { FakeLlm } from './fakeLlm';
import { bowlMatch } from './match';

const MATCH = bowlMatch(20261221);
const log = Fastify({ logger: false }).log;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

let llm: FakeLlm;
let metrics: Metrics;
let bowled: Ball[];
let watched: boolean;
const saved = vi.fn((_matchId: string, _line: { seq: number }) => Promise.resolve());
const shown = vi.fn();
const broadcast = vi.fn();
let hub: Hub;
let commentator: Commentator;

beforeEach(() => {
  vi.clearAllMocks();
  llm = new FakeLlm();
  metrics = new Metrics();
  bowled = [];
  watched = true;
  hub = {
    recentBalls: () => bowled,
    isWatched: () => watched,
    addCommentary: shown,
    broadcast,
  } as unknown as Hub;
  commentator = new Commentator(
    llm.asLlm,
    { addCommentary: saved } as unknown as Store,
    hub,
    metrics,
    log,
  );
});

async function bowl(...balls: Ball[]): Promise<void> {
  for (const ball of balls) {
    bowled.push(ball);
    commentator.afterBall(ball);
  }
  await settled();
}
const [first, second, third] = bowlMatch(1, 3, ['dot', 'one', 'dot']) as [Ball, Ball, Ball];
const linesFor = (...lines: [Ball, string][]) =>
  JSON.stringify(lines.map(([ball, line]) => ({ id: ball.seq, line })));

describe('commentary', () => {
  it('writes three balls in one call', async () => {
    llm.willSay(linesFor([first, 'Quiet start.'], [second, 'Off the mark.'], [third, 'Solid.']));
    await bowl(first, second);
    expect(llm.asked).toHaveLength(0);
    await bowl(third);
    expect(llm.asked).toHaveLength(1);
    expect(shown.mock.calls).toEqual([
      ['demo', 1, 'Quiet start.', 'llm'],
      ['demo', 2, 'Off the mark.', 'llm'],
      ['demo', 3, 'Solid.', 'llm'],
    ]);
    expect(metrics.commentary).toEqual({ llm: 3, template: 0, rejected: 0 });
  });

  it.each(['six', 'four', 'wicket'] as const)(
    'does not make anyone wait for a %s',
    async (event) => {
      const [ball] = bowlMatch(1, 1, [event]) as [Ball];
      llm.willSay(linesFor([ball, 'What a moment.']));
      await bowl(ball);
      expect(shown).toHaveBeenCalledWith('demo', 1, 'What a moment.', 'llm');
    },
  );

  it('replaces a line with a made-up fact, and only that one', async () => {
    llm.willSay(
      linesFor(
        [first, 'His 900th dot ball in this format.'],
        [second, 'They run hard.'],
        [third, 'Driven through the covers.'],
      ),
    );
    await bowl(first, second, third);
    expect(shown.mock.calls.map((call) => call[3])).toEqual(['template', 'llm', 'template']);
    expect(shown.mock.calls[0]![2]).toBe(phraseFor(first));
    expect(metrics.commentary.rejected).toBe(2);
  });

  it.each([null, 'I would rather not.', '[{"id": 1}]'])(
    'uses our own phrases when the model says %j',
    async (said) => {
      llm.willSay(said);
      await bowl(first, second, third);
      expect(shown.mock.calls.map((call) => call[3])).toEqual(Array(3).fill('template'));
    },
  );

  it('spends no calls when nobody is watching or none are left', async () => {
    watched = false;
    await bowl(first);
    watched = true;
    llm.hasRoom = false;
    await bowl(second);
    expect(llm.asked).toHaveLength(0);
    expect(shown.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      [1, 'template'],
      [2, 'template'],
    ]);
  });

  it('is saved before it is shown', async () => {
    watched = false;
    saved.mockRejectedValueOnce(new Error('database down'));
    await bowl(first, second);
    expect(shown.mock.calls.map((call) => call[1])).toEqual([2]);
  });
});

describe('what a line may say', () => {
  const [six] = bowlMatch(1, 1, ['six']) as [Ball];
  const facts = factsAbout(six, viewOf([six]));
  const squads = viewOf([six])!.squads;

  it('may use the facts of its ball', () => {
    expect(isFair(`${six.batter} takes on ${six.bowler} and hits a six.`, facts, squads)).toBe(
      true,
    );
  });

  it.each([
    'That takes him to 48.',
    'His third in a row!',
    'That completes a hat-trick.',
    'Over long-on and into the crowd.',
    'The best of his career.',
    'x'.repeat(201),
  ])('may not say "%s"', (line) => {
    expect(isFair(line, facts, squads)).toBe(false);
  });

  it('does not treat the ball id as a number it knows', () => {
    expect(isFair('That is number 4127.', { ...facts, id: 4127 }, squads)).toBe(false);
  });
});

it('has a phrase of its own for every ball, with nothing made up', () => {
  for (const ball of [...MATCH, ...bowlMatch(5), ...bowlMatch(6)]) {
    const line = phraseFor(ball);
    expect(line).not.toMatch(/[{}]|undefined|null/);
    const names = [ball.batter, ball.bowler, ball.wicket?.playerOut, ball.wicket?.fielder];
    const facts = { names, runs: totalRuns(ball) };
    expect(isGrounded(line, facts, viewOf([ball])!.squads), line).toBe(true);
  }
});

describe('innings highlights', () => {
  const end = MATCH.findIndex((ball) => ball.innings === 2) - 1;

  it('has three lines, and only true ones', async () => {
    bowled = MATCH.slice(0, end + 1);
    const highlights = new Highlights(llm.asLlm, hub, log);
    await highlights.afterBall(MATCH[end - 1]!);
    expect(broadcast).not.toHaveBeenCalled();

    llm.willSay('{"highlights": ["A big hand from the opener.", "He took 77 wickets.", ""]}');
    await highlights.afterBall(MATCH[end]!);
    const lines = highlights.of('demo')[0]!.highlights;
    expect(lines[0]).toBe('A big hand from the opener.');
    expect(lines[1]).toMatch(/ took \d wickets? for \d+ in /);
    expect(lines[2]).toMatch(/^Over \d+ was the big one/);
    expect(broadcast).toHaveBeenCalledWith('demo', {
      type: 'innings_summary',
      instance: 1,
      innings: 1,
      highlights: lines,
    });
  });

  it('come back after a restart without using a model', () => {
    bowled = MATCH;
    const highlights = new Highlights(llm.asLlm, hub, log);
    highlights.restore('demo');
    expect(highlights.of('demo').map((h) => h.innings)).toEqual([1, 2]);
    expect(highlights.of('demo')[0]!.highlights).toHaveLength(3);
    expect(llm.asked).toHaveLength(0);
  });
});
