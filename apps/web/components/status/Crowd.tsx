import { noise } from '@/lib/stage/ease';

const COLUMNS = 40;
const ROWS = 6;

/** The same halftone crowd as on the stage, laid flat. Seats fill from the middle outwards. */
export function Crowd({ lit }: { lit: number }) {
  const seats = Array.from({ length: COLUMNS * ROWS }, (_, i) => ({
    x: i % COLUMNS,
    y: Math.floor(i / COLUMNS),
    order: Math.abs((i % COLUMNS) - COLUMNS / 2) + noise(i) * 9,
  }));
  const taken = new Set([...seats].sort((a, b) => a.order - b.order).slice(0, lit));
  return (
    <svg viewBox={`0 0 ${COLUMNS} ${ROWS}`} aria-hidden className="mt-5 block w-full max-w-5xl">
      {seats.map((seat, i) => (
        <circle
          key={i}
          cx={seat.x + 0.5}
          cy={seat.y + 0.5}
          r={taken.has(seat) ? 0.42 : 0.3}
          className={taken.has(seat) ? 'fill-pop' : 'fill-field'}
        />
      ))}
    </svg>
  );
}
