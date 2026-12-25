'use client';

import {
  formatOvers,
  howOut,
  inningsIsOver,
  runRate,
  type BatterLine,
  type Scorecard as Card,
} from '@krikbuzz/shared';
import { useState } from 'react';
import { Flag } from '@/components/Flag';
import { useMatch } from '@/lib/match';
import { surname } from '@/lib/feed';
import { nameOf } from '@/lib/teams';

/** Both innings, one at a time. It follows the side batting until somebody picks the other. */
export function Scorecard() {
  const cards = useMatch((state) => state.cards);
  const ended = useMatch((state) => {
    const last = state.balls.at(-1);
    return last ? inningsIsOver(last.score) : false;
  });
  const [picked, setPicked] = useState<string | null>(null);
  const card = cards.find((c) => c.battingTeam === picked) ?? cards.at(-1);

  return (
    <section aria-labelledby="card-title" className="max-lg:pt-6">
      <h2 id="card-title" className="title text-[1.75rem] lg:text-4xl">
        Scorecard
      </h2>
      {!card && <p className="mt-3 text-soft">Fills in from the first ball.</p>}
      {cards.length > 1 && (
        <div className="mt-5 grid grid-cols-2 gap-2" role="group" aria-label="Which innings">
          {cards.map((c) => (
            <button
              key={c.innings}
              type="button"
              aria-pressed={c === card}
              onClick={() => setPicked(c.battingTeam)}
              className="press flex min-h-16 items-center gap-3 rounded-lg bg-tint px-4 text-left aria-pressed:bg-accent aria-pressed:text-on-accent lg:px-5"
            >
              <Flag team={c.battingTeam} className="h-6" />
              <span className="font-bold max-sm:sr-only lg:text-lg">{nameOf(c.battingTeam)}</span>
              <span className="ml-auto num text-4xl">
                {c.runs}/{c.wickets}
              </span>
            </button>
          ))}
        </div>
      )}
      {card && <Innings card={card} finished={card !== cards.at(-1) || ended} />}
    </section>
  );
}

/** How a batter's day went, in a scorer's words. */
function fateOf({ out }: BatterLine, finished: boolean): string {
  if (!out) return finished ? 'not out' : 'batting';
  return howOut({ ...out, fielder: out.fielder && surname(out.fielder) }, surname(out.bowler));
}

function Innings({ card, finished }: { card: Card; finished: boolean }) {
  const { wides, noballs, byes, legbyes } = card.extras;
  return (
    <div className="mt-8 grid gap-x-14 gap-y-12 lg:grid-cols-12">
      <table className="card-table lg:col-span-7">
        <caption>{nameOf(card.battingTeam)} batting</caption>
        <thead>
          <tr>
            <th scope="col">Batter</th>
            <th scope="col">Runs</th>
            <th scope="col">Balls</th>
            <th scope="col">4s</th>
            <th scope="col">6s</th>
          </tr>
        </thead>
        <tbody>
          {card.batting.map((batter) => (
            <tr key={batter.name}>
              <th scope="row">
                {batter.name}
                <span className="block text-sm font-normal text-soft">
                  {fateOf(batter, finished)}
                </span>
              </th>
              <td className="text-3xl!">{batter.runs}</td>
              <td>{batter.balls}</td>
              <td>{batter.fours}</td>
              <td>{batter.sixes}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className="pt-4!">
              Extras
              <span className="block text-sm font-normal text-soft">
                {wides} wd, {noballs} nb, {byes} b, {legbyes} lb
              </span>
            </th>
            <td className="pt-4! text-3xl!">{wides + noballs + byes + legbyes}</td>
            <td colSpan={3} />
          </tr>
        </tbody>
      </table>

      <table className="card-table self-start lg:col-span-5">
        <caption>{nameOf(card.bowlingTeam)} bowling</caption>
        <thead>
          <tr>
            <th scope="col">Bowler</th>
            <th scope="col">Wkts</th>
            <th scope="col">Runs</th>
            <th scope="col">Overs</th>
            <th scope="col">Econ</th>
          </tr>
        </thead>
        <tbody>
          {card.bowling.map(({ name, wickets, runs, legalBalls }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td className="text-3xl!">{wickets}</td>
              <td>{runs}</td>
              <td>{formatOvers(legalBalls)}</td>
              <td>{runRate(runs, legalBalls).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
