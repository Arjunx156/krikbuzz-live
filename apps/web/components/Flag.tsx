import type { ReactNode } from 'react';

/** Two flat colours each, and one shape taken from the name: a sea, a mesa, a delta, two summits. */
const FLAGS: Record<string, { cloth: string; mark: ReactNode }> = {
  HAW: {
    cloth: '#1d47a8',
    mark: (
      <path
        fill="#fff"
        d="M0 13.5q3.75-4 7.5 0t7.5 0 7.5 0 7.5 0V20H0zM0 9q3.75-4 7.5 0t7.5 0 7.5 0 7.5 0v2.1q-3.75 4-7.5 0t-7.5 0-7.5 0-7.5 0z"
      />
    ),
  },
  PAN: { cloth: '#1b1b19', mark: <path fill="#f6b912" d="M3 20 9 7h12l6 13z" /> },
  DEL: { cloth: '#0b7a75', mark: <path fill="#fff" d="M15 3.5 25.5 20h-21z" /> },
  SUM: { cloth: '#7c2350', mark: <path fill="#ffc9a8" d="M0 20 10.5 5l6 8.6L20 9l10 11z" /> },
};

/** A team's flag. Always next to the team's name or code, so it says nothing to a screen reader. */
export function Flag({ team, className = 'h-5' }: { team: string; className?: string }) {
  const { cloth, mark } = FLAGS[team] ?? FLAGS.HAW!;
  return (
    <svg aria-hidden viewBox="0 0 30 20" className={`aspect-3/2 flex-none rounded-xs ${className}`}>
      <path fill={cloth} d="M0 0h30v20H0z" />
      {mark}
    </svg>
  );
}
