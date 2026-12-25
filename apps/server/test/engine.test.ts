import {
  addBall,
  addToCards,
  emptyScorecard,
  type EngineBall,
  type Scorecard,
} from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { newMatch, next, replay, type EngineState } from '../src/sim/engine';
import { TEAMS, fixture } from '../src/sim/players';
import { createRng } from '../src/sim/rng';
import type { Outcome } from '../src/sim/weights';

function playMatch(seed: number, instance = 1): { balls: EngineBall[]; state: EngineState } {
  const rng = createRng(seed);
  let state = newMatch('test', instance);
  const balls: EngineBall[] = [];
  while (state.result === null) {
    const step = next(state, rng);
    balls.push(step.ball);
    state = step.state;
  }
  return { balls, state };
}

/** Bowls a fixed script of outcomes from the start of a match. */
function script(...outcomes: Outcome[]) {
  const rng = createRng(1);
  let state = newMatch('test', 1);
  const balls: EngineBall[] = [];
  for (const outcome of outcomes) {
    const step = next(state, rng, outcome);
    balls.push(step.ball);
    state = step.state;
  }
  return { balls, state };
}

const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
const matches = seeds.map((seed) => playMatch(seed, seed));
const allInnings = matches.flatMap(({ balls }) =>
  ([1, 2] as const).map((n) => balls.filter((b) => b.innings === n)),
);

describe('squads', () => {
  it('has four teams of eleven unique names with 5 or 6 bowlers and one keeper', () => {
    const names = TEAMS.flatMap((t) => t.players.map((p) => p.name));
    expect(new Set(names).size).toBe(44);
    for (const team of TEAMS) {
      const bowlers = team.players.filter((p) => p.bowls).length;
      expect(bowlers).toBeGreaterThanOrEqual(5);
      expect(bowlers).toBeLessThanOrEqual(6);
      expect(team.players.filter((p) => p.keeper)).toHaveLength(1);
    }
  });

  it('alternates fixtures and swaps who bats first', () => {
    const order = [1, 2, 3, 4, 5].map((n) => fixture(n).batFirst.code);
    expect(order).toEqual(['HAW', 'DEL', 'PAN', 'SUM', 'HAW']);
  });
});

describe('strike', () => {
  it('rotates on a single and stays on a dot, two or four', () => {
    const { balls } = script('one', 'dot', 'two', 'four');
    const [first, second] = [balls[0]!.batter, balls[0]!.nonStriker];
    expect(balls.map((b) => b.batter)).toEqual([first, second, second, second]);
  });

  it('swaps at the end of an over', () => {
    const { balls, state } = script('dot', 'dot', 'dot', 'dot', 'dot', 'dot');
    expect(state.striker).toBe(balls[0]!.nonStriker);
  });

  it('keeps the same batter on strike after a single off the last ball', () => {
    const { balls, state } = script('dot', 'dot', 'dot', 'dot', 'dot', 'one');
    expect(state.striker).toBe(balls[5]!.batter);
  });

  it('puts the new batter at the end the dismissed batter was', () => {
    const { balls, state } = script('wicket');
    expect(balls[0]!.wicket).not.toBeNull();
    expect([state.striker, state.nonStriker]).toContain(fixture(1).batFirst.players[2]!.name);
    expect([state.striker, state.nonStriker]).not.toContain(balls[0]!.wicket!.playerOut);
  });
});

describe('extras', () => {
  it('does not count wides and no-balls towards the over', () => {
    const { balls } = script('wide', 'noball', 'dot');
    expect(balls.map((b) => b.ballInOver)).toEqual([0, 0, 1]);
    expect(balls.map((b) => b.display)).toEqual(['0.0', '0.0', '0.1']);
  });

  it('counts byes towards the over', () => {
    expect(script('bye').balls[0]!.ballInOver).toBe(1);
  });

  it('gives a free hit after a no-ball and carries it over a wide', () => {
    const { balls } = script('noball', 'wide', 'dot', 'dot');
    expect(balls.map((b) => b.isFreeHit)).toEqual([false, true, true, false]);
  });

  it('allows only a run out on a free hit', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng = createRng(seed);
      const noball = next(newMatch('test', 1), rng, 'noball');
      expect(next(noball.state, rng, 'wicket').ball.wicket?.kind).toBe('runout');
    }
  });
});

describe('over 200 full matches', () => {
  it('ends every innings at 10 wickets, 120 balls or the target, and no later', () => {
    for (const innings of allInnings) {
      innings.forEach((ball, i) => {
        const s = ball.score;
        const chased = s.target !== null && s.runs >= s.target;
        const done = s.wickets === 10 || s.legalBalls === 120 || chased;
        expect(done).toBe(i === innings.length - 1);
      });
    }
  });

  it('sets the target one past the first innings', () => {
    for (const { balls } of matches) {
      const first = balls.filter((b) => b.innings === 1).at(-1)!;
      expect(balls.at(-1)!.score.target).toBe(first.score.runs + 1);
      expect(first.score.target).toBeNull();
    }
  });

  it('remembers the first innings all through the chase', () => {
    const rng = createRng(3);
    let state = newMatch('test', 1);
    while (!state.inningsOver) state = next(state, rng).state;
    const first = state.score;
    expect(state.firstInnings).toBeNull();
    while (state.result === null) {
      state = next(state, rng).state;
      expect(state.firstInnings).toEqual(first);
    }
  });

  it('never lets a bowler bowl consecutive overs or more than four', () => {
    for (const innings of allInnings) {
      const bowlerByOver = new Map<number, string>();
      for (const ball of innings) {
        // the same bowler finishes the over they started
        expect(bowlerByOver.get(ball.over) ?? ball.bowler).toBe(ball.bowler);
        bowlerByOver.set(ball.over, ball.bowler);
      }
      const order = [...bowlerByOver.values()];
      order.forEach((name, i) => expect(name).not.toBe(order[i - 1]));
      for (const name of new Set(order)) {
        expect(order.filter((n) => n === name).length).toBeLessThanOrEqual(4);
      }
    }
  });

  it('has a scorecard that agrees with the running score on every ball', () => {
    for (const innings of allInnings) {
      const card: Scorecard = emptyScorecard(innings[0]!);
      for (const ball of innings) {
        addBall(card, ball);
        expect([card.runs, card.wickets, card.legalBalls]).toEqual([
          ball.score.runs,
          ball.score.wickets,
          ball.score.legalBalls,
        ]);
      }
      const { wides, noballs, byes, legbyes } = card.extras;
      const offTheBat = card.batting.reduce((sum, b) => sum + b.runs, 0);
      expect(offTheBat + wides + noballs + byes + legbyes).toBe(card.runs);
      const conceded = card.bowling.reduce((sum, b) => sum + b.runs, 0);
      expect(conceded + byes + legbyes).toBe(card.runs);
      const runOuts = card.batting.filter((b) => b.out?.kind === 'runout').length;
      expect(card.bowling.reduce((sum, b) => sum + b.wickets, 0) + runOuts).toBe(card.wickets);
    }
  });

  it('says where every scoring stroke and every catch went, and nothing else', () => {
    for (const { shot, runsBat, wicket } of allInnings.flat()) {
      expect(shot !== null).toBe(runsBat > 0 || wicket?.kind === 'caught');
      if (!shot) continue;
      expect(shot.angleDeg).toBeGreaterThanOrEqual(0);
      expect(shot.angleDeg).toBeLessThan(360);
      // only a boundary reaches the rope
      expect(shot.distance === 1).toBe(runsBat >= 4);
    }
  });

  it('has each catch taken where that fielder stands', () => {
    const catches = allInnings.flat().filter((ball) => ball.wicket?.kind === 'caught');
    const keepers = new Set(
      TEAMS.flatMap((t) => t.players.filter((p) => p.keeper)).map((p) => p.name),
    );
    let behind = 0;
    for (const { wicket, shot, bowler } of catches) {
      const fielder = wicket!.fielder!;
      const angle = shot!.angleDeg;
      if (keepers.has(fielder)) {
        behind += 1;
        expect(Math.abs(angle - 180)).toBeLessThanOrEqual(8);
      } else if (fielder === bowler) {
        expect(Math.min(angle, 360 - angle)).toBeLessThanOrEqual(6);
      }
    }
    expect(behind / catches.length).toBeGreaterThan(0.12);
    expect(behind / catches.length).toBeLessThan(0.28);
  });

  it('averages a believable first innings', () => {
    const totals = matches.map((m) => m.balls.filter((b) => b.innings === 1).at(-1)!.score.runs);
    const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
    expect(mean).toBeGreaterThan(155);
    expect(mean).toBeLessThan(180);
  });

  it('has batters who can bat and tail-enders who cannot', () => {
    const cards = matches.flatMap(({ balls }) => balls.reduce<Scorecard[]>(addToCards, []));
    const averageAt = (place: number) => {
      const lines = cards.flatMap((card) => card.batting[place] ?? []);
      const outs = lines.filter((line) => line.out).length;
      return lines.reduce((sum, line) => sum + line.runs, 0) / outs;
    };
    expect(averageAt(0)).toBeGreaterThan(26);
    expect(averageAt(0)).toBeLessThan(42);
    expect(averageAt(6)).toBeLessThan(averageAt(0));
    expect(averageAt(10)).toBeLessThan(9);
  });

  it('starts and finishes with pace, and has spin in the middle', () => {
    const style = new Map(TEAMS.flatMap((t) => t.players.map((p) => [p.name, p.bowls])));
    for (const ball of allInnings.flat()) {
      if (ball.over < 4 || ball.over >= 16) expect(style.get(ball.bowler)).toBe('pace');
      if (ball.over === 6 || ball.over === 13) expect(style.get(ball.bowler)).toBe('spin');
    }
  });

  it('rebuilds the exact state by replaying stored balls', () => {
    for (const { balls, state } of matches.slice(0, 20)) {
      const start = newMatch(state.matchId, state.instance);
      expect(balls.reduce(replay, start)).toEqual(state);
    }
  });
});

describe('determinism', () => {
  it('bowls the same first 30 balls for the same seed', () => {
    const { balls } = playMatch(20261221);
    const lines = balls
      .slice(0, 30)
      .map(
        (b) =>
          `${b.display} ${b.bowler} to ${b.batter}: ${b.event} ${b.score.runs}/${b.score.wickets}`,
      );
    expect(lines).toMatchSnapshot();
    expect(playMatch(20261221).balls).toEqual(balls);
  });
});
