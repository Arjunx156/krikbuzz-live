import type { Ball } from '@krikbuzz/shared';
import { isKeeper, isLeftHanded } from '../sim/players';

// Where the ball went, in a commentator's words. It is read off the same angle the page draws, so
// the words and the picture cannot disagree.

/** Nearer than this, a catch was taken by somebody in the ring of close fielders. */
const RING = 0.6;

interface Slice {
  /** Degrees clockwise from the bowler, for a right-hander. */
  endsAt: number;
  alongTheGrass: string;
  inTheAir: string;
  /** Who stands there, near and far. */
  near: string;
  deep: string;
}
const slice = (
  endsAt: number,
  alongTheGrass: string,
  inTheAir: string,
  near: string,
  deep: string,
): Slice => ({ endsAt, alongTheGrass, inTheAir, near, deep });

const STRAIGHT = ['straight down the ground', 'straight over the sight screen'] as const;
const SLICES: readonly Slice[] = [
  slice(10, ...STRAIGHT, 'mid-off', 'long-off'),
  slice(33, 'past mid-off', 'over long-off', 'mid-off', 'long-off'),
  slice(78, 'through cover', 'over cover', 'cover', 'deep cover'),
  slice(102, 'past point', 'over point', 'point', 'deep point'),
  slice(145, 'behind point', 'over backward point', 'backward point', 'deep backward point'),
  slice(172, 'down to third man', 'over third man', 'short third man', 'third man'),
  slice(188, 'past the keeper', 'over the keeper', 'slip', 'third man'),
  slice(222, 'down to fine leg', 'over fine leg', 'short fine leg', 'fine leg'),
  slice(258, 'behind square leg', 'over fine leg', 'backward square leg', 'deep square leg'),
  slice(282, 'out to square leg', 'over square leg', 'square leg', 'deep square leg'),
  slice(327, 'through mid-wicket', 'over mid-wicket', 'mid-wicket', 'deep mid-wicket'),
  slice(350, 'past mid-on', 'over long-on', 'mid-on', 'long-on'),
  slice(360, ...STRAIGHT, 'mid-on', 'long-on'),
];

/** "through cover", or "at deep cover" for a catch. Null when there is nothing to add. */
export function whereItWent({ shot, batter, bowler, runsBat, wicket }: Ball): string | null {
  if (!shot) return null;
  // a left-hander's field is the mirror image
  const angle = isLeftHanded(batter) ? (360 - shot.angleDeg) % 360 : shot.angleDeg;
  const { alongTheGrass, inTheAir, near, deep } = SLICES.find(({ endsAt }) => angle <= endsAt)!;
  if (wicket?.kind === 'caught') {
    const { fielder } = wicket;
    if (fielder === bowler || isKeeper(fielder)) return null;
    return `at ${shot.distance < RING ? near : deep}`;
  }
  return runsBat === 6 ? inTheAir : alongTheGrass;
}
