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
import { Crest } from '@/components/Crest';
import { useMatch } from '@/lib/match';
import { surname } from '@/lib/feed';
import { nameOf, worldOf } from '@/lib/teams';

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
    <section aria-labelledby="card-title" className="lg:mt-6">
      <h2 id="card-title" className="title text-2xl lg:text-3xl">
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
              style={worldOf(c.battingTeam)}
              className="press panel-box flex min-h-18 items-center gap-3 px-3 py-2 text-left aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent lg:gap-4 lg:px-5"
            >
              <Crest team={c.battingTeam} className="size-11 lg:size-14" />
              <span className="font-bold max-sm:sr-only lg:text-lg">{nameOf(c.battingTeam)}</span>
              <span className="ml-auto score text-4xl lg:text-5xl">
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
    <div className="mt-4 panel-box grid gap-x-12 gap-y-10 p-4 sm:p-6 lg:grid-cols-12 lg:p-8">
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
            <tr key={batter.name} className={batter.out ? 'text-soft' : ''}>
              <th scope="row">
                <span className="text-text">{batter.name}</span>
                <span className="block text-sm font-normal text-soft">
                  {fateOf(batter, finished)}
                </span>
              </th>
              <td className="num text-3xl text-text">{batter.runs}</td>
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
            <td className="num pt-4! text-2xl">{wides + noballs + byes + legbyes}</td>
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
              <td className="num text-3xl">{wickets}</td>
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
