import type { CSSProperties } from 'react';

/**
 * Each team is a colour world. The side batting owns the screen, and the side bowling is the
 * colour that breaks into it, so who is on top is something you see before you read it.
 *
 * Every fixture pairs a dark field with a light one, so the two sides also differ for people who
 * cannot tell the hues apart.
 */
export interface TeamColours {
  /** Full-bleed background. */
  field: string;
  /** Stripes and stands, a step away from the field. */
  shade: string;
  /** The stands behind the score: the field with its lights turned down. */
  stand: string;
  /** Text and big shapes on the field. */
  on: string;
  /** The darkest colour in this world. */
  ink: string;
  /** Paper: the panel behind tables and long text. Ink goes on it. */
  sheet: string;
  /** For the one thing on screen that should shout. */
  pop: string;
  onPop: string;
}

const TEAMS: Record<string, TeamColours> = {
  // marigold and plum
  PAN: {
    field: '#ffb81c',
    shade: '#f5a300',
    stand: '#ea8a06',
    on: '#2b0b3a',
    ink: '#2b0b3a',
    sheet: '#ffe5ad',
    pop: '#d3134e',
    onPop: '#ffffff',
  },
  // harbour blue and sea foam
  HAW: {
    field: '#1845d6',
    shade: '#1238b4',
    stand: '#0f2f9b',
    on: '#ffffff',
    ink: '#08154a',
    sheet: '#d7e2ff',
    pop: '#62f2cf',
    onPop: '#08154a',
  },
  // river green and sand
  DEL: {
    field: '#08684c',
    shade: '#05563e',
    stand: '#04493a',
    on: '#ffffff',
    ink: '#03251b',
    sheet: '#cfeedd',
    pop: '#ffc53d',
    onPop: '#03251b',
  },
  // alpenglow pink and maroon
  SUM: {
    field: '#ff9dbb',
    shade: '#fb84a8',
    stand: '#ee6d96',
    on: '#430823',
    ink: '#430823',
    sheet: '#ffe0e9',
    pop: '#c4104f',
    onPop: '#ffffff',
  },
};

export const coloursOf = (code: string): TeamColours => TEAMS[code] ?? TEAMS.PAN!;

/** The same colours as CSS variables, so the whole page changes sides when the batting does. */
export function worldOf(batting: string, bowling: string): CSSProperties {
  const home = coloursOf(batting);
  const away = coloursOf(bowling);
  return {
    '--field': home.field,
    '--shade': home.shade,
    '--on': home.on,
    '--ink': home.ink,
    '--sheet': home.sheet,
    '--pop': home.pop,
    '--on-pop': home.onPop,
    '--tint': `color-mix(in oklab, ${home.ink} 9%, ${home.sheet})`,
    '--away': away.field,
    '--away-shade': away.shade,
    '--on-away': away.on,
  } as CSSProperties;
}
