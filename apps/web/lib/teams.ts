import { TEAM_NAMES } from '@krikbuzz/shared';
import type { CSSProperties } from 'react';

/** The colour of a team's floodlights, and the bright metal of its crest for text and buttons. */
export interface TeamColours {
  glow: string;
  accent: string;
  /** Text on the accent. */
  onAccent: string;
}

const TEAMS: Record<string, TeamColours> = {
  HAW: { glow: '#2f6bff', accent: '#86aeff', onAccent: '#071535' },
  PAN: { glow: '#ff9d0a', accent: '#ffc64a', onAccent: '#2a1700' },
  DEL: { glow: '#00b8a0', accent: '#58e6cd', onAccent: '#00231d' },
  SUM: { glow: '#ff8a55', accent: '#ffb594', onAccent: '#331003' },
};

export const coloursOf = (code: string): TeamColours => TEAMS[code] ?? TEAMS.HAW!;
export const nameOf = (code: string): string => TEAM_NAMES[code] ?? code;

/** Every team has a crest in public/crests, named after its code. */
export const crestOf = (code: string): string =>
  `/crests/${(TEAMS[code] ? code : 'HAW').toLowerCase()}.webp`;

/** One team's colours as CSS variables, for everything inside the element that gets them. */
export function worldOf(code: string, rival = code): CSSProperties {
  const { glow, accent, onAccent } = coloursOf(code);
  return {
    '--glow': glow,
    '--accent': accent,
    '--on-accent': onAccent,
    '--rival': coloursOf(rival).glow,
  } as CSSProperties;
}
