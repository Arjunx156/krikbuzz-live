import type { Ball } from '@krikbuzz/shared';
import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { factsAbout, type BallFacts } from '../src/ai/ballFacts';
import { addsSomething, isFair } from '../src/ai/claims';
import { Commentator } from '../src/ai/commentary';
import { whereItWent } from '../src/ai/field';
import { Highlights } from '../src/ai/highlights';
import { phraseFor } from '../src/ai/phrases';
import { squadsOf } from '../src/ai/view';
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

/** What the simulator does with a ball: ask for our line, send it, then tell the commentator. */
async function bowl(...balls: Ball[]): Promise<void> {
  for (const bare of balls) {
    const line = commentator.lineFor(bare);
    const ball = { ...bare, commentary: line, commentarySource: line ? 'template' : null } as Ball;
    bowled.push(ball);
    commentator.afterBall(ball);
  }
  await settled();
}
const [first, second, third] = bowlMatch(1, 3, ['dot', 'one', 'dot']) as [Ball, Ball, Ball];
const linesFor = (...lines: [Ball, string][]) =>
  JSON.stringify(lines.map(([ball, line]) => ({ id: ball.seq, line })));

describe('commentary', () => {
  it('writes three balls in one call, from facts taken when each was bowled', async () => {
    llm.willSay(
      linesFor(
        [first, 'A quiet start, and nothing on offer.'],
        [second, 'Off the mark at last, with a push.'],
        [third, 'Solid defence, with no risk taken.'],
      ),
    );
    await bowl(first, second);
    expect(llm.asked).toHaveLength(0);
    await bowl(third);
    expect(llm.asked).toHaveLength(1);
    const { deliveries } = JSON.parse(llm.asked[0]!.messages[1]!.content!) as {
      deliveries: BallFacts[];
    };
    expect(deliveries.map((facts) => [facts.id, facts.what])).toEqual([
      [1, 'no run'],
      [2, 'one run'],
      [3, 'no run'],
    ]);
    expect(shown.mock.calls).toEqual([
      ['demo', 1, 'A quiet start, and nothing on offer.', 'llm'],
      ['demo', 2, 'Off the mark at last, with a push.', 'llm'],
      ['demo', 3, 'Solid defence, with no risk taken.', 'llm'],
    ]);
    expect(metrics.commentary).toEqual({ llm: 3, template: 0, rejected: 0 });
  });

  it.each(['six', 'wicket'] as const)('does not make anyone wait for a %s', async (event) => {
    const [ball] = bowlMatch(1, 1, [event]) as [Ball];
    llm.willSay(linesFor([ball, 'What a moment to choose.']));
    await bowl(ball);
    expect(shown).toHaveBeenCalledWith('demo', 1, 'What a moment to choose.', 'llm');
  });

  it('replaces a line with a made-up fact, and only that one', async () => {
    llm.willSay(
      linesFor(
        [first, 'His 900th dot ball in this format.'],
        [second, 'They run hard and get there.'],
        [third, 'Thumped into the crowd.'],
      ),
    );
    await bowl(first, second, third);
    expect(shown.mock.calls.map((call) => call[3])).toEqual(['template', 'llm', 'template']);
    expect(shown.mock.calls[0]![2]).toBe(phraseFor(factsAbout(first, [first])));
    expect(metrics.commentary.rejected).toBe(2);
  });

  it('tells the model what was said lately, so it says something else', async () => {
    llm.willSay(linesFor([first, 'A quiet start, and nothing on offer.']), null);
    const [six, another] = bowlMatch(1, 2, ['six', 'six']) as [Ball, Ball];
    await bowl(six);
    await bowl(another);
    const { lately } = JSON.parse(llm.asked[1]!.messages[1]!.content!) as { lately: string[] };
    expect(lately).toHaveLength(1);
  });

  it.each([null, 'I would rather not.', '[{"id": 1}]'])(
    'uses our own phrases when the model says %j',
    async (said) => {
      llm.willSay(said);
      await bowl(first, second, third);
      expect(shown.mock.calls.map((call) => call[3])).toEqual(Array(3).fill('template'));
    },
  );

  it('puts our own line inside the ball when no model will write one', async () => {
    watched = false;
    await bowl(first);
    watched = true;
    llm.hasRoom = false;
    await bowl(second);
    expect(llm.asked).toHaveLength(0);
    // so there is no second message, and the line is still saved
    expect(shown).not.toHaveBeenCalled();
    expect(bowled.map((ball) => ball.commentarySource)).toEqual(['template', 'template']);
    expect(saved.mock.calls.map((call) => call[1].seq)).toEqual([1, 2]);
  });

  it('writes a line for a ball that came from another server without one', async () => {
    watched = false;
    bowled.push(first);
    commentator.afterBall(first);
    await settled();
    expect(shown).toHaveBeenCalledWith('demo', 1, expect.any(String), 'template');
  });

  it('is saved before it is shown', async () => {
    saved.mockRejectedValueOnce(new Error('database down'));
    await bowl(first, second, third);
    expect(shown.mock.calls.map((call) => call[1])).toEqual([2, 3]);
  });
});

describe('where a ball went', () => {
  const [ball] = bowlMatch(1, 1, ['four']) as [Ball];
  const right = { ...ball, batter: 'Ishaan Thorat' };
  const left = { ...ball, batter: 'Neel Vaswani' };
  const at = (angleDeg: number, distance = 1) => ({ shot: { angleDeg, distance } });

  it('has a name that mirrors for a left-hander', () => {
    expect(whereItWent({ ...right, ...at(50) })).toBe('through cover');
    expect(whereItWent({ ...left, ...at(310) })).toBe('through cover');
    expect(whereItWent({ ...right, ...at(310) })).toBe('through mid-wicket');
    expect(whereItWent({ ...right, ...at(300), runsBat: 6 })).toBe('over mid-wicket');
  });

  it('is a fielding place for a catch', () => {
    const caught = (fielder: string, angle: number, distance: number) =>
      whereItWent({
        ...right,
        ...at(angle, distance),
        runsBat: 0,
        wicket: { kind: 'caught', playerOut: right.batter, fielder },
      });
    expect(caught('Aarav Kale', 340, 0.9)).toBe('at long-on');
    expect(caught('Aarav Kale', 340, 0.4)).toBe('at mid-on');
    // the keeper and the bowler say enough by themselves
    expect(caught('Nikhil Kelaskar', 180, 0.17)).toBeNull();
    expect(caught(right.bowler, 2, 0.24)).toBeNull();
  });
});

describe('what a line may say', () => {
  const [six] = bowlMatch(1, 1, ['six']) as [Ball];
  const facts = { ...factsAbout(six, [six]), went: 'over mid-wicket' };
  const fair = (line: string, about: BallFacts = facts) => isFair(line, about, squadsOf(1));

  it('may use the facts of its ball', () => {
    expect(fair(`${facts.batter} takes on ${facts.bowler} and hits a six over midwicket.`)).toBe(
      true,
    );
  });

  it.each([
    'That takes him to 48.',
    'His third in a row!',
    'That completes a hat-trick.',
    'Over long-on and away.',
    'Into the crowd it goes.',
    'The best of his career.',
    'A yorker, and he still hits it.',
    'He is caught in the deep.',
    'That is the wicket they needed.',
    'Raced away for four.',
    'That is fifty for him.',
    'They win it with a swing of the bat.',
    'All out, and what an end.',
    'Shades of Kohli in that one.',
    'x'.repeat(201),
  ])('may not say "%s"', (line) => {
    expect(fair(line)).toBe(false);
  });

  it('may say each of those when the ball proves it', () => {
    const out = { player: 'Kale', how: 'caught', fielder: 'Qazi' };
    expect(
      fair('Kale is caught, and they are all out.', { ...facts, out, inningsEnds: 'all out' }),
    ).toBe(true);
    expect(fair('That is fifty, brought up in style.', { ...facts, milestone: 50 })).toBe(true);
    expect(fair('The Panthers win it.', { ...facts, matchResult: 'Plateau Panthers won' })).toBe(
      true,
    );
  });

  it('does not treat the ball id as a number it knows', () => {
    expect(fair('That is number 4127.', { ...facts, id: 4127 })).toBe(false);
  });

  it('has to say something the row beside it does not', () => {
    const out = { player: 'Luthra', how: 'caught', fielder: 'Wadkar' };
    const about: BallFacts = { ...facts, batter: 'Luthra', bowler: 'Qazi', out };
    expect(addsSomething('Luthra is caught by Wadkar off Qazi.', about)).toBe(false);
    expect(addsSomething('Qazi to Luthra, no run.', about)).toBe(false);
    expect(addsSomething('Luthra goes big and finds Wadkar waiting.', about)).toBe(true);
  });
});

it('has a phrase of its own for every ball, and our own checker finds nothing wrong with it', () => {
  for (const match of [MATCH, bowlMatch(5), bowlMatch(6)]) {
    for (const [i, ball] of match.entries()) {
      const facts = factsAbout(ball, match.slice(0, i + 1));
      const line = phraseFor(facts);
      expect(line).not.toMatch(/[{}]|undefined|null| [.,]| {2}/);
      expect(isFair(line, facts, squadsOf(1)), line).toBe(true);
    }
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

  it('are in our own words while nobody is watching', async () => {
    bowled = MATCH.slice(0, end + 1);
    watched = false;
    const highlights = new Highlights(llm.asLlm, hub, log);
    await highlights.afterBall(MATCH[end]!);
    expect(highlights.of('demo')[0]!.highlights[0]).toMatch(
      / top scored with \d+ from \d+ balls\.$/,
    );
    expect(llm.asked).toHaveLength(0);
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
