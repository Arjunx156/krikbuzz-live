import { TEAM_NAMES } from '@krikbuzz/shared';

export const nameOf = (code: string): string => TEAM_NAMES[code] ?? code;
