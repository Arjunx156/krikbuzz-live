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

/** A steep chase makes batters swing harder: more boundaries, more wickets. */
export function weightsFor(legalBalls: number, requiredRate: number | null): Weights {
  const base = PHASE_WEIGHTS[phaseOf(legalBalls)];
  if (requiredRate === null || requiredRate <= PRESSURE_RATE) return base;
  return {
    ...base,
    four: base.four * PRESSURE_BOOST,
    six: base.six * PRESSURE_BOOST,
    wicket: base.wicket * PRESSURE_BOOST,
  };
}
