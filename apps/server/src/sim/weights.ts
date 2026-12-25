import { BALLS_PER_OVER } from '@krikbuzz/shared';

export type Outcome =
  'dot' | 'one' | 'two' | 'three' | 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'bye';

export type Weights = Readonly<Record<Outcome, number>>;
export type Phase = 'powerplay' | 'middle' | 'death';

// tuned so an innings lands around 145 to 195
const PHASE_WEIGHTS: Readonly<Record<Phase, Weights>> = {
  powerplay: {
    dot: 0.38,
    one: 0.25,
    two: 0.06,
    three: 0.01,
    four: 0.14,
    six: 0.05,
    wicket: 0.045,
    wide: 0.035,
    noball: 0.01,
    bye: 0.02,
  },
  middle: {
    dot: 0.34,
    one: 0.34,
    two: 0.08,
    three: 0.01,
    four: 0.09,
    six: 0.05,
    wicket: 0.045,
    wide: 0.025,
    noball: 0.005,
    bye: 0.02,
  },
  death: {
    dot: 0.27,
    one: 0.28,
    two: 0.09,
    three: 0.01,
    four: 0.13,
    six: 0.1,
    wicket: 0.07,
    wide: 0.03,
    noball: 0.01,
    bye: 0.01,
  },
};

const PRESSURE_RATE = 12;
const PRESSURE_BOOST = 1.15;

export function phaseOf(legalBalls: number): Phase {
  const over = Math.floor(legalBalls / BALLS_PER_OVER) + 1;
  if (over <= 6) return 'powerplay';
  return over <= 15 ? 'middle' : 'death';
}

/** How well each place in the order bats. The first four are batters, the last few are not. */
const SKILL = [1, 1, 1, 1, 0.95, 0.85, 0.7, 0.5, 0.35, 0.25, 0.15];

/**
 * What the next ball is likely to be. A steep chase makes batters swing harder, so there are more
 * boundaries and more wickets. A weaker batter misses more, gets out more and hits less.
 */
export function weightsFor(
  legalBalls: number,
  requiredRate: number | null,
  battingPlace: number,
): Weights {
  const base = PHASE_WEIGHTS[phaseOf(legalBalls)];
  const boost = requiredRate !== null && requiredRate > PRESSURE_RATE ? PRESSURE_BOOST : 1;
  const lack = 1 - SKILL[battingPlace]!;
  const boundaries = boost * (1.05 - 0.75 * lack);
  return {
    ...base,
    dot: base.dot * (1 + 0.6 * lack),
    four: base.four * boundaries,
    six: base.six * boundaries,
    wicket: base.wicket * boost * (0.85 + 2.2 * lack),
  };
}
