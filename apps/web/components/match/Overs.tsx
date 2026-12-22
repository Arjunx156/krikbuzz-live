'use client';

import { OVERS_PER_INNINGS, type Scorecard } from '@krikbuzz/shared';
import { useMatch } from '@/lib/match';
import { tallestOver } from '@/lib/overs';
import { coloursOf } from '@/lib/teams';

/** Runs in every over as a skyline, one side in front of the other. A dot on top is a wicket. */
export function Overs() {
  const cards = useMatch((state) => state.cards);
  const tallest = tallestOver(cards);
  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="overs-title" className="far bg-sheet pt-10 pb-8">
      <h2 id="overs-title" className="px-4 heading sm:px-6">
        Runs in each over
      </h2>
      <p className="mt-2 flex gap-5 px-4 font-semibold sm:px-6">
        {cards.map((card) => (
          <span key={card.innings} className="inline-flex items-center gap-2">
            <span
              aria-hidden
              className="lean size-4"
              style={{ background: coloursOf(card.battingTeam).field }}
            />
            {card.battingTeam}
          </span>
        ))}
      </p>
      <div aria-hidden className="mt-6 flex h-56 items-end gap-0.5 px-1 sm:px-3">
        {Array.from({ length: OVERS_PER_INNINGS }, (_, over) => (
          <div key={over} className="flex h-full flex-1 flex-col justify-end">
            <div className="relative flex flex-1 items-end">
              {cards.map((card, i) => (
                <Bar key={card.innings} card={card} over={over} tallest={tallest} front={i > 0} />
              ))}
            </div>
            <span className="h-6 pt-1 text-center text-[0.8125rem] font-semibold">
              {(over + 1) % 5 === 0 ? over + 1 : ''}
            </span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Runs in each over</caption>
        <thead>
          <tr>
            <th scope="col">Over</th>
            {cards.map((card) => (
              <th key={card.innings} scope="col">
                {card.battingTeam}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.max(...cards.map((c) => c.overs.length)) }, (_, over) => (
            <tr key={over}>
              <th scope="row">{over + 1}</th>
              {cards.map((card) => (
                <td key={card.innings}>{card.overs[over]?.runs ?? 'not bowled'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Bar(props: { card: Scorecard; over: number; tallest: number; front: boolean }) {
  const { card, over, tallest, front } = props;
  const line = card.overs.find((o) => o.over === over);
  if (!line) return null;
  const { field, ink, pop } = coloursOf(card.battingTeam);
  const share = line.runs / tallest;
  // the side batting second stands in front, a little narrower, so both can be read
  const width = front ? 'inset-x-0 mr-[38%]' : 'inset-x-0 ml-[18%]';
  return (
    <div className={`absolute bottom-0 h-full ${width}`}>
      <div className="on-scroll-grow-up h-full">
        <div
          className="h-full origin-bottom transition-[scale] duration-500 ease-slam"
          style={{ background: field, scale: `1 ${Math.max(0.012, share)}` }}
        />
      </div>
      <div
        className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-0.5 pb-1"
        style={{ bottom: `${share * 100}%` }}
      >
        {Array.from({ length: line.wickets }, (_, i) => (
          <span
            key={i}
            className="aspect-square w-[70%] max-w-3 rounded-full"
            style={{ background: front ? pop : ink }}
          />
        ))}
      </div>
    </div>
  );
}
