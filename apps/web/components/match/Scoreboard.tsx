'use client';

import { inningsIsOver, projectedScore } from '@krikbuzz/shared';
import { useShallow } from 'zustand/react/shallow';
import { Brand } from '@/components/Brand';
import { Crest } from '@/components/Crest';
import { Menu } from '@/components/Menu';
import { situation } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';
import { nameOf } from '@/lib/teams';
import { ConnectionButton } from './Connection';
import { NowCard } from './NowCard';

/** One six would project a score of 720, so wait two overs before guessing. */
const ENOUGH_TO_PROJECT = 12;

/** The score under the floodlights. `small` leaves only the top bar on a phone. */
export function Scoreboard({ small }: { small: boolean }) {
  return (
    <header className="relative">
      {/* on a phone it stops short, so the card below hangs over its edge */}
      <div
        aria-hidden
        className={`arena on-field absolute! inset-x-0 top-0 lg:bottom-0 ${small ? 'max-lg:bottom-0' : 'bottom-24'}`}
      />
      <div className="relative">
        <div className="on-field wrap flex min-h-14 items-center justify-between bg-transparent! lg:min-h-18">
          <Brand />
          <div className="flex items-center gap-1">
            <ConnectionButton />
            <Menu />
          </div>
        </div>
        <div
          className={`wrap grid gap-x-14 gap-y-5 pt-3 lg:grid-cols-[1fr_25rem] lg:items-end lg:pt-8 lg:pb-10 ${small ? 'max-lg:hidden' : ''}`}
        >
          <Score />
          <NowCard />
        </div>
      </div>
    </header>
  );
}

function Score() {
  const line = useMatch(useShallow(scorelineOf));
  // the score is simply there when the page opens; digits that change after that roll in
  const playing = useMatch((state) => state.animate);
  const first = useMatch((state) => (state.cards.length > 1 ? state.cards[0] : undefined));
  if (!line) {
    return (
      <div role="status" className="on-field bg-transparent!">
        <p className="num text-[min(6.5rem,23vw)] lg:text-[11rem]">---</p>
        <p className="mt-2 title text-2xl">Finding the match</p>
      </div>
    );
  }
  const { score, batting, bowling } = line;
  const { runs, wickets, overs, runRate, requiredRate, legalBalls, target } = score;
  const rates = [`Run rate ${runRate.toFixed(2)}`];
  if (requiredRate !== null && !inningsIsOver(score)) {
    rates.push(`Required ${requiredRate.toFixed(2)}`);
  } else if (target === null && legalBalls >= ENOUGH_TO_PROJECT) {
    rates.push(`Projected ${projectedScore(runs, legalBalls)} at current rate`);
  }
  return (
    <div className="on-field gap-x-10 bg-transparent! lg:grid lg:grid-cols-[auto_1fr] lg:items-center">
      <Crest team={batting} className="size-52 max-lg:hidden xl:size-60" />
      <div>
        <div className="flex items-center gap-3 lg:gap-5">
          <Crest team={batting} className="size-14 lg:hidden" />
          <p className="text-lg leading-tight font-bold lg:text-3xl">
            {nameOf(batting)}
            <span className="sr-only">{` ${runs} for ${wickets} after ${overs} overs`}</span>
          </p>
          <p className="ml-auto flex items-center gap-2 text-right font-semibold tabular-nums lg:ml-2 lg:gap-3 lg:text-xl">
            <span className="lg:order-1">
              {first ? (
                `${first.battingTeam} ${first.runs}/${first.wickets}`
              ) : (
                <>
                  v <span className="lg:hidden">{bowling}</span>
                  <span className="max-lg:hidden">{nameOf(bowling)}</span>
                </>
              )}
            </span>
            <Crest team={bowling} className="size-9 lg:size-12" />
          </p>
        </div>
        <p aria-hidden className="mt-2 flex items-baseline gap-3 lg:gap-6">
          <Digits
            text={`${runs}/${wickets}`}
            still={!playing}
            className="-ml-[0.04em] text-[min(6.75rem,24vw)] lg:text-[11rem]"
          />
          <span>
            <span className="num text-4xl lg:text-6xl">{overs}</span>
            <span className="block">overs</span>
          </span>
        </p>
        <p className="mt-1.5 title text-[1.6rem] lg:mt-3 lg:text-4xl">{situation(line)}</p>
        <p className="mt-2 flex flex-wrap gap-x-5 tabular-nums lg:text-lg">
          {rates.map((rate) => (
            <span key={rate.split(' ')[0]}>{rate}</span>
          ))}
        </p>
      </div>
    </div>
  );
}

/** Only the digits that changed roll. The keys are what tells React which ones those are. */
export function Digits(props: { text: string; still: boolean; className: string }) {
  return (
    <span className={`digits num ${props.className}`} data-still={props.still}>
      {[...props.text].map((digit, i) => (
        <span key={`${i}${digit}`}>{digit}</span>
      ))}
    </span>
  );
}
