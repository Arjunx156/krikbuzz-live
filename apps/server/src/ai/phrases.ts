import type { Ball, WicketKind } from '@krikbuzz/shared';

// Our own commentary, for when no model is free. No numbers in here, so none can be wrong.

const PHRASES: Record<Exclude<Ball['event'], 'wicket'>, readonly string[]> = {
  dot: [
    'Nothing doing there. {bowler} wins that one.',
    '{batter} can only find a fielder.',
    'Tidy from {bowler}, and no run.',
    'Defended by {batter}.',
    '{bowler} keeps {batter} quiet.',
    '{batter} looks for the gap and does not find it.',
  ],
  single: [
    '{batter} nudges it away and they jog through.',
    'Easy single for {batter}.',
    'Worked into the gap by {batter} for one.',
    'Quick call, quick feet, and they are home.',
    '{batter} turns the strike over.',
  ],
  double: [
    'Good running. {batter} comes back for the second.',
    '{batter} finds the gap and they hurry back.',
    'Well placed by {batter}, and they get two.',
    'Pushed hard for the second, and safely in.',
  ],
  triple: [
    'Chased down just inside the rope. They run three.',
    'Great running from {batter}, all the way back for a third.',
    'Hauled in before the boundary, and they take three.',
  ],
  four: [
    'Cracked away by {batter}, and nobody is stopping that.',
    'That races off the bat. {batter} does not need to run.',
    '{batter} takes on {bowler} and wins that one.',
    '{batter} pierces the field and it beats everyone to the rope.',
    'Timed beautifully by {batter}.',
    'Four more, and {bowler} will want that one back.',
  ],
  six: [
    'That is huge from {batter}.',
    '{batter} gets under it and it just keeps going.',
    'Clean as you like from {batter}. All the way.',
    '{bowler} can only watch that one sail over the rope.',
    'Swung hard, hit sweetly, gone for six.',
  ],
  wide: [
    '{bowler} loses the line. Wide called.',
    'Out of reach of {batter}, and the umpire spreads the arms.',
    'A free run for the batting side. {bowler} has to bowl it again.',
  ],
  noball: [
    '{bowler} oversteps. No-ball, and a free hit to come.',
    'No-ball from {bowler}. The next one is a free hit.',
  ],
  bye: ['It beats bat and keeper, and that is a bye.', 'No bat on it, and they run a bye.'],
  legbye: [
    'Off the pads, and they scamper through.',
    'No bat on that. Leg bye.',
    'It rolls away off the pad, and they run.',
  ],
};

const WICKETS: Record<WicketKind, readonly string[]> = {
  bowled: [
    '{bowler} knocks the stumps over. {out} has to go.',
    '{bowler} hits the stumps, and {out} is on the way back.',
    '{out} misses, {bowler} does not. Bowled.',
  ],
  caught: [
    'Up in the air, and {fielder} takes it. {out} is gone.',
    '{fielder} holds on, and {bowler} has the wicket.',
    '{out} goes for it once too often. Safe hands from {fielder}.',
  ],
  lbw: ['On the pad, and up goes the finger. {out} is lbw.', '{bowler} traps {out} in front.'],
  runout: [
    'Mix-up in the middle, and {out} is short of the crease.',
    'Sharp work from {fielder}. {out} is run out.',
  ],
  stumped: [
    '{out} wanders out, and {fielder} whips off the bails.',
    'Out of the crease and stumped. Quick work from {fielder}.',
  ],
};

/** Always the same line for the same ball, and seldom the same line twice running. */
export function phraseFor(ball: Ball): string {
  const { event, wicket, batter, bowler, seq } = ball;
  const choices = wicket ? WICKETS[wicket.kind] : PHRASES[event as keyof typeof PHRASES];
  const names: Record<string, string> = {
    batter,
    bowler,
    out: wicket?.playerOut ?? batter,
    fielder: wicket?.fielder ?? 'the fielder',
  };
  return choices[seq % choices.length]!.replace(/\{(\w+)\}/g, (_, who: string) => names[who]!);
}
