'use client';

import {
  formatOvers,
  howOut,
  inningsIsOver,
  runRate,
  TEAM_NAMES,
  type Scorecard as Card,
} from '@krikbuzz/shared';
import { useState } from 'react';
import { useMatch } from '@/lib/match';
import { surname } from '@/lib/overs';
import { coloursOf } from '@/lib/teams';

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
    <section aria-labelledby="card-title" className="far pt-10 pb-10">
      <h2 id="card-title" className="px-4 heading sm:px-6">
        Scorecard
      </h2>
      {!card && <p className="px-4 py-6 sm:px-6">Fills in from the first ball.</p>}
      {cards.length > 1 && (
        <div className="mt-4 grid grid-cols-2" role="group" aria-label="Which innings">
          {cards.map((c) => {
            const { field, on } = coloursOf(c.battingTeam);
            const chosen = c === card;
            return (
              <button
                key={c.innings}
                type="button"
                aria-pressed={chosen}
                onClick={() => setPicked(c.battingTeam)}
                style={chosen ? { background: field, color: on } : undefined}
                className="press flex min-h-14 items-baseline justify-between gap-2 px-4 py-3 text-left aria-[pressed=false]:bg-tint sm:px-6"
              >
                <span className="font-semibold">{c.battingTeam}</span>
                <span className="text-2xl big-narrow">
                  {c.runs}/{c.wickets}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {card && <Innings card={card} finished={card !== cards.at(-1) || ended} />}
    </section>
  );
}

function Innings({ card, finished }: { card: Card; finished: boolean }) {
  const { wides, noballs, byes, legbyes } = card.extras;
  const extras = wides + noballs + byes + legbyes;
  return (
    <div className="px-4 sm:px-6">
      <table className="card-table mt-6">
        <caption>{TEAM_NAMES[card.battingTeam] ?? card.battingTeam} batting</caption>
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
                <span className="block text-[0.9375rem] font-normal">
                  {batter.out
                    ? howOut(
                        {
                          ...batter.out,
                          fielder: batter.out.fielder && surname(batter.out.fielder),
                        },
                        surname(batter.out.bowler),
                      )
                    : finished
                      ? 'not out'
                      : 'batting'}
                </span>
              </th>
              <td className="text-3xl big-narrow">{batter.runs}</td>
              <td>{batter.balls}</td>
              <td>{batter.fours}</td>
              <td>{batter.sixes}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">
              Extras
              <span className="block text-[0.9375rem] font-normal">
                {wides} wd, {noballs} nb, {byes} b, {legbyes} lb
              </span>
            </th>
            <td className="text-3xl big-narrow">{extras}</td>
            <td colSpan={3} />
          </tr>
        </tbody>
      </table>

      <table className="card-table mt-9">
        <caption>{TEAM_NAMES[card.bowlingTeam] ?? card.bowlingTeam} bowling</caption>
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
          {card.bowling.map((bowler) => (
            <tr key={bowler.name}>
              <th scope="row">{bowler.name}</th>
              <td className="text-3xl big-narrow">{bowler.wickets}</td>
              <td>{bowler.runs}</td>
              <td>{formatOvers(bowler.legalBalls)}</td>
              <td>{runRate(bowler.runs, bowler.legalBalls).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
