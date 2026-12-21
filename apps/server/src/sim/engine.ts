import {
  BALLS_PER_OVER,
  WICKETS_PER_INNINGS,
  battersCrossed,
  buildScore,
  eventOf,
  inningsIsOver,
  isLegal,
  totalRuns,
  type Delivery,
  type EngineBall,
  type Extra,
  type Score,
  type Shot,
  type WicketKind,
} from '@krikbuzz/shared';
import { fixture, type Player, type Team } from './players';
import { pick, pickWeighted, type Rng } from './rng';
import { weightsFor, type Outcome } from './weights';

// The engine is pure: state and rng in, ball and new state out. No clock, no I/O.

const MAX_OVERS_PER_BOWLER = 4;

export interface EngineState {
  matchId: string;
  instance: number;
  innings: 1 | 2;
  batting: Team;
  bowling: Team;
  score: Score;
  striker: string;
  nonStriker: string;
  /** Index into the batting order of the next player in. */
  nextBatter: number;
  /** Null between overs; the next ball picks someone. */
  bowler: string | null;
  lastBowler: string | null;
  oversBowled: Readonly<Record<string, number>>;
  freeHit: boolean;
  inningsOver: boolean;
  /** Set once the match is decided. */
  result: string | null;
}

function startInnings(
  matchId: string,
  instance: number,
  innings: 1 | 2,
  batting: Team,
  bowling: Team,
  target: number | null,
): EngineState {
  return {
    matchId,
    instance,
    innings,
    batting,
    bowling,
    score: buildScore(0, 0, 0, target),
    striker: batting.players[0]!.name,
    nonStriker: batting.players[1]!.name,
    nextBatter: 2,
    bowler: null,
    lastBowler: null,
    oversBowled: {},
    freeHit: false,
    inningsOver: false,
    result: null,
  };
}

export function newMatch(matchId: string, instance: number): EngineState {
  const { batFirst, bowlFirst } = fixture(instance);
  return startInnings(matchId, instance, 1, batFirst, bowlFirst, null);
}

function startChase(first: EngineState): EngineState {
  const target = first.score.runs + 1;
  return startInnings(first.matchId, first.instance, 2, first.bowling, first.batting, target);
}

/** Bowls one ball. `forced` lets an admin choose the outcome. */
export function next(
  state: EngineState,
  rng: Rng,
  forced?: Outcome,
): { ball: EngineBall; state: EngineState } {
  if (state.result !== null) throw new Error('match is over');
  const current = state.inningsOver ? startChase(state) : state;
  const bowler = current.bowler ?? pickBowler(current, rng);
  const outcome =
    forced ?? pickWeighted(rng, weightsFor(current.score.legalBalls, current.score.requiredRate));
  const delivery = playOut(current, bowler, outcome, rng);
  return apply(current, bowler, delivery);
}

/**
 * Feeds a stored ball back through the same rules. This is how a restart rebuilds the match.
 * Throws if the ball does not fit, which happens when squads or rules changed since it was bowled.
 */
export function replay(state: EngineState, ball: EngineBall): EngineState {
  const current = state.inningsOver ? startChase(state) : state;
  const rebuilt = apply(current, ball.bowler, ball);
  const key = ({ batter, nonStriker, score }: EngineBall) =>
    [batter, nonStriker, score.runs, score.wickets, score.overs].join(' ');
  if (key(rebuilt.ball) !== key(ball)) {
    throw new Error(`ball ${ball.display} does not follow from the match so far`);
  }
  return rebuilt.state;
}

/**
 * Least-used bowler goes next, never the one who just bowled. Keeping everyone within one over
 * of each other means five bowlers with four overs each always cover all twenty.
 */
function pickBowler(state: EngineState, rng: Rng): string {
  const bowled = (p: Player) => state.oversBowled[p.name] ?? 0;
  const available = state.bowling.players.filter(
    (p) => p.bowls && p.name !== state.lastBowler && bowled(p) < MAX_OVERS_PER_BOWLER,
  );
  const fewest = Math.min(...available.map(bowled));
  return pick(
    rng,
    available.filter((p) => bowled(p) === fewest),
  ).name;
}

const BAT_RUNS = { dot: 0, one: 1, two: 2, three: 3, four: 4, six: 6 } as const;

/** Turns an outcome such as "wicket" into a full delivery: how, who, and where it went. */
function playOut(state: EngineState, bowler: string, outcome: Outcome, rng: Rng): Delivery {
  const offTheBat = (runs: number, extra: Extra | null = null): Delivery => ({
    runsBat: runs,
    extra,
    wicket: null,
    shot: shotFor(state, runs, rng),
  });
  const extraOnly = (extra: Extra): Delivery => ({ runsBat: 0, extra, wicket: null, shot: null });

  switch (outcome) {
    case 'wide':
      return extraOnly({ type: 'wide', runs: rng() < 0.05 ? 5 : 1 });
    case 'bye': {
      const type = rng() < 0.35 ? 'bye' : 'legbye';
      const runs = Number(pickWeighted(rng, { '1': 0.8, '2': 0.08, '4': 0.12 }));
      return extraOnly({ type, runs });
    }
    case 'noball': {
      const runs = Number(pickWeighted(rng, { '0': 0.5, '1': 0.25, '4': 0.15, '6': 0.1 }));
      return offTheBat(runs, { type: 'noball', runs: 1 });
    }
    case 'wicket':
      return dismissal(state, bowler, rng);
    default:
      return offTheBat(BAT_RUNS[outcome]);
  }
}

const DISMISSALS: Readonly<Record<'pace' | 'spin', Record<WicketKind, number>>> = {
  pace: { caught: 0.6, bowled: 0.2, lbw: 0.13, runout: 0.07, stumped: 0 },
  spin: { caught: 0.52, bowled: 0.16, lbw: 0.15, runout: 0.07, stumped: 0.1 },
};

function dismissal(state: EngineState, bowlerName: string, rng: Rng): Delivery {
  const fielders = state.bowling.players;
  const style = fielders.find((p) => p.name === bowlerName)?.bowls ?? 'pace';
  // a run out is the only way to go on a free hit
  const kind = state.freeHit ? 'runout' : pickWeighted(rng, DISMISSALS[style]);

  if (kind === 'runout') {
    const runsBat = rng() < 0.4 ? 1 : 0;
    const playerOut = rng() < 0.5 ? state.striker : state.nonStriker;
    const wicket = { kind, playerOut, fielder: pick(rng, fielders).name };
    return { runsBat, extra: null, wicket, shot: shotFor(state, runsBat, rng) };
  }

  let fielder: string | null = null;
  if (kind === 'caught') fielder = pick(rng, fielders).name;
  if (kind === 'stumped') fielder = fielders.find((p) => p.keeper)!.name;
  return {
    runsBat: 0,
    extra: null,
    wicket: { kind, playerOut: state.striker, fielder },
    shot: null,
  };
}

const between = (rng: Rng, low: number, high: number) => low + rng() * (high - low);

/** Where a scoring shot went, for a right-hander, then mirrored for a left-hander. */
function shotFor(state: EngineState, runs: number, rng: Rng): Shot | null {
  if (runs === 0) return null;
  let angle: number;
  let distance = 1;
  if (runs === 6) {
    angle = between(rng, 300, 420); // straight and leg side, wrapping past 360
  } else if (runs === 4) {
    angle = between(rng, 0, 360);
  } else {
    angle = rng() < 0.5 ? between(rng, 60, 120) : between(rng, 240, 300);
    const [low, high] = runs === 1 ? [0.3, 0.6] : runs === 2 ? [0.55, 0.85] : [0.8, 0.95];
    distance = Math.round(between(rng, low, high) * 100) / 100;
  }
  const angleDeg = Math.round(angle) % 360;
  const striker = state.batting.players.find((p) => p.name === state.striker);
  return { angleDeg: striker?.leftHanded ? (360 - angleDeg) % 360 : angleDeg, distance };
}

/** Applies the laws of the game to one delivery. The only place match state changes. */
function apply(
  state: EngineState,
  bowler: string,
  { runsBat, extra, wicket, shot }: Delivery,
): { ball: EngineBall; state: EngineState } {
  const delivery: Delivery = { runsBat, extra, wicket, shot };
  const legal = isLegal(delivery);
  const before = state.score;
  const score = buildScore(
    before.runs + totalRuns(delivery),
    before.wickets + (wicket ? 1 : 0),
    before.legalBalls + (legal ? 1 : 0),
    before.target,
  );
  const ballInOver = (before.legalBalls % BALLS_PER_OVER) + (legal ? 1 : 0);
  const overDone = ballInOver === BALLS_PER_OVER;

  const ball: EngineBall = {
    matchId: state.matchId,
    instance: state.instance,
    innings: state.innings,
    over: Math.floor(before.legalBalls / BALLS_PER_OVER),
    ballInOver,
    display: score.overs,
    battingTeam: state.batting.code,
    bowlingTeam: state.bowling.code,
    batter: state.striker,
    nonStriker: state.nonStriker,
    bowler,
    ...delivery,
    isLegal: legal,
    isFreeHit: state.freeHit,
    score,
    event: eventOf(delivery),
  };

  // Order matters: runs swap the ends, then the new batter takes the empty end, then the over
  // ends. A single off the last ball swaps twice, so the same batter keeps the strike.
  let ends: [string, string] = [state.striker, state.nonStriker];
  if (battersCrossed(delivery)) ends = [ends[1], ends[0]];
  let nextBatter = state.nextBatter;
  if (wicket && score.wickets < WICKETS_PER_INNINGS) {
    const incoming = state.batting.players[nextBatter]!.name;
    nextBatter += 1;
    ends = ends[0] === wicket.playerOut ? [incoming, ends[1]] : [ends[0], incoming];
  }
  if (overDone) ends = [ends[1], ends[0]];

  const inningsOver = inningsIsOver(score);
  const oversBowled = overDone
    ? { ...state.oversBowled, [bowler]: (state.oversBowled[bowler] ?? 0) + 1 }
    : state.oversBowled;

  return {
    ball,
    state: {
      ...state,
      score,
      striker: ends[0],
      nonStriker: ends[1],
      nextBatter,
      bowler: overDone ? null : bowler,
      lastBowler: overDone ? bowler : state.lastBowler,
      oversBowled,
      // a wide on a free hit does not use it up
      freeHit: extra?.type === 'noball' || (state.freeHit && !legal),
      inningsOver,
      result: inningsOver && state.innings === 2 ? describeResult(state, score) : null,
    },
  };
}

function describeResult(state: EngineState, { runs, wickets, target }: Score): string {
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const toDefend = target! - 1;
  if (runs > toDefend) {
    return `${state.batting.code} won by ${count(WICKETS_PER_INNINGS - wickets, 'wicket')}`;
  }
  if (runs === toDefend) return 'Match tied';
  return `${state.bowling.code} won by ${count(toDefend - runs, 'run')}`;
}
