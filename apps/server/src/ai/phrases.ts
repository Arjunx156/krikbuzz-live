import type { BallFacts } from './ballFacts';

// Our own commentary, for when no model is free. A line says what the ball looked like or what it
// means, because who bowled to whom and what it was worth are already on the screen next to it.
// {went} is where the ball went, such as "through cover", or for a catch where it was taken.

const LINES = {
  dot: [
    'No way through. That round goes to {bowler}.',
    '{batter} looks for the gap and does not find it.',
    'Tidy from {bowler}.',
    '{batter} keeps it out, and that is all.',
    'Nothing on offer for {batter}.',
    'The pressure builds. {bowler} gives nothing away.',
    '{batter} has to wait.',
    'Good ball, and {batter} respects it.',
    'They think about a run and think again.',
    '{bowler} keeps {batter} quiet.',
  ],
  single: [
    '{batter} works it {went} and jogs through.',
    'Pushed {went}, and they swap ends.',
    'Quick call, quick feet, and {batter} is home.',
    'A little nudge {went} is enough.',
    'Eased {went}, and they cross.',
    'No risk taken. {batter} rolls it {went}.',
    '{batter} is happy with one {went}.',
    'Easy pickings {went}.',
    'Tapped {went} with time to spare.',
    'Soft hands from {batter}, and it trickles {went}.',
  ],
  double: [
    '{batter} puts it {went} and comes back for the second.',
    'Well placed {went}, and they run hard.',
    'They turn at once. Good running between the wickets.',
    'Plenty of room {went}, so back they come.',
    'Placed {went}, and there was always a second in it.',
    '{batter} wants two, and gets them {went}.',
  ],
  triple: [
    'Hauled in just short of the rope, and they run three.',
    'All the way back for a third. {batter} is puffing.',
    'Hit {went}, and it pulls up just short of the rope.',
  ],
  four: [
    'Cracked {went}, and nobody is stopping that.',
    '{batter} beats the field {went}.',
    'That races away {went}.',
    'Timed to perfection {went}.',
    '{batter} threads it {went} and does not bother to run.',
    '{bowler} will want that one back. It flies {went}.',
    'Struck clean {went}, and only the rope stops it.',
    'A gap {went}, and {batter} does not miss it.',
    '{batter} leans on it {went}, and away it goes.',
    'Shot. Hit {went} with real intent.',
  ],
  six: [
    'Huge. {batter} sends it {went}.',
    'Up it goes {went}, and it just keeps going.',
    'Clean as you like {went}.',
    '{bowler} can only watch it sail {went}.',
    'Swung hard, hit sweetly, gone {went}.',
    '{batter} gets under it and lifts it {went}.',
    'No doubt about that one. All the way {went}.',
    '{batter} launches it {went}. What a hit.',
    'Picked up early and sent miles {went}.',
    'That one had height, distance and {batter} behind it.',
  ],
  wide: [
    '{bowler} loses the line and has to bowl it again.',
    'Too far away for {batter} to reach.',
    'A gift for the batting side.',
    '{bowler} strays, and the arms go out.',
    'Nowhere near {batter}. That one costs a run.',
  ],
  bye: ['Past the bat, past everyone, and they scamper through.', 'No bat on it, and they run.'],
  legbye: ['Off the pads, and they scamper through.', 'It rolls away off the pad, and they run.'],
} as const;

const RARE = {
  fiveWides: 'So wide that it runs all the way to the rope. Five to the total.',
  fourByes: 'Past the bat, past everyone and all the way to the rope.',
  fourLegByes: 'Off the pads and away to the rope.',
  noBall: 'No-ball from {bowler}, so the next one is a free hit.',
  noBallHit: 'No-ball, and {batter} makes it worse {went}. A free hit to come.',
};

const WICKETS: Record<string, readonly string[]> = {
  bowled: [
    '{bowler} knocks the stumps over, and {out} has to go.',
    '{out} misses, {bowler} hits.',
    'The stumps are a mess, and {out} is on the way back.',
    'The bails are off, and {bowler} knew it at once.',
  ],
  caught: [
    '{out} picks out {fielder} {went}.',
    'Up in the air, and {fielder} takes it {went}.',
    '{fielder} holds on {went}, and {bowler} has the wicket.',
    '{out} goes for it once too often. Safe hands from {fielder} {went}.',
    '{fielder} hardly has to move {went}. {out} cannot believe it.',
  ],
  'caught behind': [
    'A thin edge, and {fielder} takes it behind the stumps.',
    '{out} gets a touch, and {fielder} does the rest.',
    'Caught behind. {bowler} knew it at once.',
  ],
  'caught and bowled': [
    'Back to {bowler}, who holds on. {out} is gone.',
    '{out} hits it back at {bowler}, and that is that.',
  ],
  lbw: [
    'On the pad, and up goes the finger. {out} has to go.',
    '{bowler} traps {out} in front.',
    'Plumb. {out} does not wait around.',
  ],
  'run out': [
    'Mix-up in the middle, and {out} is short of the crease.',
    'Sharp work from {fielder}, and {out} is not quick enough.',
    'Yes, no, too late. {out} is run out by {fielder}.',
  ],
  stumped: [
    '{out} wanders out, and {fielder} whips off the bails.',
    'Out of the crease, and {fielder} does the rest.',
  ],
};

/** Always the same line for the same ball, and seldom the same line twice running. */
export function phraseFor(facts: BallFacts): string {
  const { id, bowler, batter, went = '', out } = facts;
  const words: Record<string, string> = {
    bowler,
    batter,
    went,
    out: out?.player ?? batter,
    fielder: out?.fielder ?? 'the fielder',
  };
  const choices = choicesFor(facts);
  const line = choices[id % choices.length]!.replace(
    /\{(\w+)\}/g,
    (_, word: string) => words[word]!,
  );
  // a ball stored before catches had a place leaves a hole where {went} was
  return [line.replace(/ +(?=[.,])/g, ''), ...andAlso(facts)].join(' ');
}

function choicesFor({ what, runs, offTheBat, out }: BallFacts): readonly string[] {
  if (out) return WICKETS[out.how]!;
  switch (what) {
    case 'wide':
      return runs > 1 ? [RARE.fiveWides] : LINES.wide;
    case 'no-ball':
      return [offTheBat > 0 ? RARE.noBallHit : RARE.noBall];
    case 'bye':
      return runs === 4 ? [RARE.fourByes] : LINES.bye;
    case 'leg bye':
      return runs === 4 ? [RARE.fourLegByes] : LINES.legbye;
    default: {
      const { dot, single, double, triple, four, six } = LINES;
      return { 0: dot, 1: single, 2: double, 3: triple, 4: four }[offTheBat] ?? six;
    }
  }
}

/** What the ball also meant: a fifty, the end of the innings, the end of the match. */
function andAlso({ milestone, batter, batterNow, inningsEnds, matchResult, score }: BallFacts) {
  const also: string[] = [];
  if (milestone) {
    const balls = batterNow!.split(' from ')[1];
    also.push(`That is ${milestone === 50 ? 'fifty' : 'a hundred'} for ${batter} from ${balls}.`);
  }
  if (matchResult) also.push(`${matchResult}.`);
  else if (inningsEnds === 'all out') also.push(`All out for ${score!.split(' ')[0]}.`);
  else if (inningsEnds) also.push(`The innings closes on ${score}.`);
  return also;
}
