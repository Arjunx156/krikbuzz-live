'use client';

import {
  formatOvers,
  howOut,
  inningsIsOver,
  plural,
  runRate,
  type BatterLine,
  type Scorecard as Card,
} from '@krikbuzz/shared';
import { useState, type CSSProperties } from 'react';
import { Badge } from '@/components/Badge';
import { surname } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { nameOf } from '@/lib/teams';

type OnShots = (batter: string) => void;

/** Both innings, one at a time. It follows the side batting until somebody picks the other. */
export function Scorecard({ onShots }: { onShots: OnShots }) {
  const cards = useMatch((state) => state.cards);
  const ended = useMatch((state) => {
    const last = state.balls.at(-1);
    return last ? inningsIsOver(last.score) : false;
  });
  const [picked, setPicked] = useState<string | null>(null);
  const now = cards.at(-1);
  const card = cards.find((c) => c.battingTeam === picked) ?? now;
  return (
    <section aria-labelledby="card-title" className="pt-5">
      <h2 id="card-title" className="sr-only">
        Scorecard
      </h2>
      {!card && <p className="text-soft">Fills in from the first ball.</p>}
      {cards.length > 1 && (
        <div className="mb-6 grid grid-cols-2 gap-2" role="group" aria-label="Which innings">
          {cards.map((c) => (
            <button
              key={c.innings}
              type="button"
              aria-pressed={c === card}
              onClick={() => setPicked(c.battingTeam)}
              className="press flex min-h-16 items-center gap-3 rounded-lg bg-tint px-4 text-left hover:bg-line aria-pressed:bg-accent aria-pressed:text-on-accent"
            >
              <Badge team={c.battingTeam} className="w-9" sizes="2.25rem" />
              <span className="leading-tight font-semibold max-sm:sr-only">
                {nameOf(c.battingTeam)}
              </span>
              <span className="ml-auto num text-4xl">
                {c.runs}/{c.wickets}
              </span>
            </button>
          ))}
        </div>
      )}
      {card && (
        <div className="grid gap-10">
          {/* the ground only has the shots of the innings that is on */}
          <Batting
            card={card}
            finished={card !== now || ended}
            onShots={card === now ? onShots : null}
          />
          <Bowling card={card} />
          <Partnerships card={card} />
        </div>
      )}
    </section>
  );
}

/** How a batter's day went, in a scorer's words. */
function fateOf({ out }: BatterLine, finished: boolean): string {
  if (!out) return finished ? 'not out' : 'batting';
  return howOut({ ...out, fielder: out.fielder && surname(out.fielder) }, surname(out.bowler));
}

function Batting(props: { card: Card; finished: boolean; onShots: OnShots | null }) {
  const { card, finished, onShots } = props;
  const { wides, noballs, byes, legbyes } = card.extras;
  const squad = useMatch((state) => state.squads[card.battingTeam]) ?? [];
  const toCome = squad.filter((name) => !card.batting.some((batter) => batter.name === name));
  return (
    <div>
      <table className="card-table">
        <caption>{nameOf(card.battingTeam)} batting</caption>
        <thead>
          <tr>
            <th scope="col">Batter</th>
            <Column short="R" name="Runs" />
            <Column short="B" name="Balls" />
            <Column short="4s" name="Fours" />
            <Column short="6s" name="Sixes" />
            <Column short="SR" name="Strike rate, the runs from 100 balls" wide />
          </tr>
        </thead>
        <tbody>
          {card.batting.map((batter) => {
            const { name, runs, balls, fours, sixes, out } = batter;
            return (
              <tr key={name}>
                <th scope="row">
                  {onShots ? (
                    <button
                      type="button"
                      title={`Show ${surname(name)}'s shots on the ground`}
                      onClick={() => onShots(name)}
                      className="text-left font-semibold hover:underline"
                    >
                      {name}
                    </button>
                  ) : (
                    name
                  )}
                  <span className="block" data-in={!out && !finished ? true : undefined}>
                    {fateOf(batter, finished)}
                  </span>
                </th>
                <td data-main>{runs}</td>
                <td>{balls}</td>
                <td>{fours}</td>
                <td>{sixes}</td>
                <td>{balls === 0 ? '-' : ((runs / balls) * 100).toFixed(1)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">
              Extras
              <span className="block">
                {wides} wd, {noballs} nb, {byes} b, {legbyes} lb
              </span>
            </th>
            <td data-main>{wides + noballs + byes + legbyes}</td>
            <td colSpan={4} />
          </tr>
          <tr>
            <th scope="row">
              Total
              <span className="block">
                {formatOvers(card.legalBalls)} overs,{' '}
                {runRate(card.runs, card.legalBalls).toFixed(2)} an over
              </span>
            </th>
            <td data-main colSpan={5}>
              {card.runs}/{card.wickets}
            </td>
          </tr>
        </tfoot>
      </table>
      {toCome.length > 0 && (
        <p className="mt-4 text-pretty text-soft">
          <span className="font-semibold text-text">{finished ? 'Did not bat' : 'Yet to bat'}</span>{' '}
          {toCome.join(', ')}
        </p>
      )}
    </div>
  );
}

const Bowling = ({ card }: { card: Card }) => (
  <table className="card-table">
    <caption>{nameOf(card.bowlingTeam)} bowling</caption>
    <thead>
      <tr>
        <th scope="col">Bowler</th>
        <Column short="O" name="Overs" />
        <Column short="M" name="Maidens, overs without a run" />
        <Column short="R" name="Runs" />
        <Column short="W" name="Wickets" />
        <Column short="Econ" name="Economy, the runs in an over" wide />
      </tr>
    </thead>
    <tbody>
      {card.bowling.map(({ name, wickets, runs, maidens, legalBalls }) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          <td>{formatOvers(legalBalls)}</td>
          <td>{maidens}</td>
          <td>{runs}</td>
          <td data-main>{wickets}</td>
          <td>{runRate(runs, legalBalls).toFixed(2)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** The letters every scorecard has, and what they stand for. */
const Column = ({ short, name, wide }: { short: string; name: string; wide?: boolean }) => (
  <th scope="col" className={wide ? 'w-14!' : ''}>
    <abbr title={name} className="no-underline">
      {short}
    </abbr>
  </th>
);

/** What each pair added, and the wicket that ended it. The best stand has the darkest bar. */
function Partnerships({ card: { partnerships, fallOfWickets } }: { card: Card }) {
  const best = Math.max(1, ...partnerships.map(({ runs }) => runs));
  return (
    <section aria-label="Partnerships">
      <h3 className="mb-4 text-xl font-bold">Partnerships</h3>
      <ol className="grid gap-4">
        {partnerships.map(({ batters, runs, balls, open }, i) => {
          const end = fallOfWickets[i];
          return (
            <li key={i}>
              <p className="flex items-baseline justify-between gap-4">
                <span className="font-semibold">{batters.map(surname).join(' and ')}</span>
                <span className="whitespace-nowrap text-soft">
                  <span className="num text-[1.375rem] text-text">{runs}</span> from {balls}
                </span>
              </p>
              <div
                aria-hidden
                className="stand"
                data-best={runs === best || undefined}
                style={{ '--share': runs / best } as CSSProperties}
              />
              <p className="text-sm text-soft">
                {open || !end
                  ? 'Still together'
                  : `${surname(end.player)} out at ${end.runs}/${end.wicket}, after ${plural(Number(end.overs), 'over')}`}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
