import { TEAM_NAMES } from '@krikbuzz/shared';
import type { CSSProperties } from 'react';

/** A team is one deep colour, with white text on it, and one bright colour that stands out on it. */
export interface TeamColours {
  field: string;
  accent: string;
  /** Text on the bright colour. */
  onAccent: string;
}

const TEAMS: Record<string, TeamColours> = {
  HAW: { field: '#12348f', accent: '#9dbcff', onAccent: '#0a1c4d' },
  PAN: { field: '#4b1a5e', accent: '#ffc247', onAccent: '#2c0d38' },
  DEL: { field: '#07553b', accent: '#74e3b3', onAccent: '#04301f' },
  SUM: { field: '#86153a', accent: '#ffa3ba', onAccent: '#3e0a1b' },
};

export const coloursOf = (code: string): TeamColours => TEAMS[code] ?? TEAMS.HAW!;
export const nameOf = (code: string): string => TEAM_NAMES[code] ?? code;

/** Every team has a crest in public/crests, named after its code. */
export const crestOf = (code: string): string =>
  `/crests/${(TEAMS[code] ? code : 'HAW').toLowerCase()}.webp`;

/** One team's colours as CSS variables, for everything inside the element that gets them. */
export function worldOf(code: string, rival = code): CSSProperties {
  const { field, accent, onAccent } = coloursOf(code);
  return {
    '--field': field,
    '--accent': accent,
    '--on-accent': onAccent,
    '--rival': coloursOf(rival).field,
  } as CSSProperties;
}
