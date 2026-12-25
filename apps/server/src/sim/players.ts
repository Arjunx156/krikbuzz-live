import { TEAM_NAMES } from '@krikbuzz/shared';

export interface Player {
  name: string;
  leftHanded: boolean;
  bowls: 'pace' | 'spin' | null;
  keeper: boolean;
}

export interface Team {
  code: string;
  name: string;
  /** In batting order. */
  players: readonly Player[];
}

const bat = (name: string, leftHanded = false): Player => ({
  name,
  leftHanded,
  bowls: null,
  keeper: false,
});
const keeper = (name: string, leftHanded = false): Player => ({
  ...bat(name, leftHanded),
  keeper: true,
});
const pace = (name: string, leftHanded = false): Player => ({
  ...bat(name, leftHanded),
  bowls: 'pace',
});
const spin = (name: string, leftHanded = false): Player => ({
  ...bat(name, leftHanded),
  bowls: 'spin',
});

// Every team and player here is invented.
const hawks: Team = {
  code: 'HAW',
  name: TEAM_NAMES.HAW!,
  players: [
    bat('Ishaan Thorat'),
    bat('Neel Vaswani', true),
    bat('Rohan Vakharia'),
    keeper('Joel Colaco'),
    bat('Kunal Wadkar'),
    pace('Tejas Bhonsle'),
    spin('Omkar Lobo', true),
    pace('Dev Ranade'),
    spin('Farhan Dastoor'),
    pace('Sarang Nambiar', true),
    pace('Imran Qazi'),
  ],
};

const panthers: Team = {
  code: 'PAN',
  name: TEAM_NAMES.PAN!,
  players: [
    bat('Ravi Menon'),
    bat('Aarav Kale', true),
    bat('Vihaan Sardesai'),
    bat('Kabir Luthra'),
    keeper('Nikhil Kelaskar'),
    spin('Samar Chaudhuri', true),
    pace('Yash Kulthe'),
    spin('Manan Dholakia'),
    pace('Arnav Gokhale'),
    pace('Zaid Contractor'),
    pace('Ritesh Barua', true),
  ],
};

const drifters: Team = {
  code: 'DEL',
  name: TEAM_NAMES.DEL!,
  players: [
    bat('Aditya Bhaduri', true),
    bat('Soham Lahiri'),
    bat('Vivaan Seth'),
    bat('Karan Talwar'),
    keeper('Pranav Iyengar'),
    pace('Mihir Gomes'),
    spin('Anirban Kundu'),
    pace('Gautam Rodricks', true),
    spin('Rehan Mukadam'),
    pace('Tanmay Purohit'),
    pace('Shaan Siddiqi'),
  ],
};

const strikers: Team = {
  code: 'SUM',
  name: TEAM_NAMES.SUM!,
  players: [
    bat('Lakshya Thapliyal'),
    bat('Dhruv Bisht'),
    bat('Rudra Pangtey', true),
    keeper('Siddhant Kotwal'),
    bat('Parth Semwal'),
    pace('Ayaan Wangchuk'),
    spin('Jatin Dogra', true),
    pace('Varun Katoch'),
    spin('Ishan Chhetri'),
    pace('Naveen Uniyal'),
    pace('Akash Rongmei'),
  ],
};

export const TEAMS = [hawks, panthers, drifters, strikers] as const;

const namesOf = (matches: (player: Player) => boolean) =>
  new Set<string | null>(TEAMS.flatMap((team) => team.players.filter(matches).map((p) => p.name)));
const leftHanders = namesOf((player) => player.leftHanded);
const keepers = namesOf((player) => player.keeper);
export const isLeftHanded = (name: string): boolean => leftHanders.has(name);
export const isKeeper = (name: string | null): boolean => keepers.has(name);

/**
 * Who plays instance n, batting side first. Fixtures alternate, and each pair swaps who bats
 * first the next time it meets. Working it out from n means a restart needs nothing saved.
 */
export function fixture(instance: number): { batFirst: Team; bowlFirst: Team } {
  const [a, b] = instance % 2 === 1 ? [hawks, panthers] : [drifters, strikers];
  const swap = Math.floor((instance - 1) / 2) % 2 === 1;
  return swap ? { batFirst: b, bowlFirst: a } : { batFirst: a, bowlFirst: b };
}
