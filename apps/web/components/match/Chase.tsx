'use client';

import { BALLS_PER_INNINGS, projectedScore } from '@krikbuzz/shared';
import { useShallow } from 'zustand/react/shallow';
import { FitText } from '@/components/FitText';
import { chase, closing, plural } from '@/lib/feed';
import { useMatch } from '@/lib/match';
import { scorelineOf } from '@/lib/store';

/** One six would project a score of 720, so wait two overs before guessing. */
const ENOUGH_BALLS = 12;

/** The one sum everybody is doing in their head, at the size it deserves. */
export function Chase() {
  const line = useMatch(useShallow(scorelineOf));
  if (!line) return null;
  const { score, batting } = line;
  const need = chase(score);
  const over = closing(line);

  if (over) {
    return (
      <section
        aria-labelledby="chase-title"
        data-team={batting}
        className="weave bg-field px-4 pt-8 pb-7 text-on sm:px-6"
      >
        <h2 id="chase-title" className="heading">
          {over.title}
        </h2>
        <p className="mt-4">
          <span className="sr-only">{over.big}</span>
          <FitText text={over.big} size={over.big.length > 4 ? 28 : 46} />
        </p>
        <p className="mt-4 text-lg">{over.note}</p>
      </section>
    );
  }

  if (!need) {
    const early = score.legalBalls < ENOUGH_BALLS;
    const left = BALLS_PER_INNINGS - score.legalBalls;
    const projected = projectedScore(score.runs, score.legalBalls);
    return (
      <section
        aria-labelledby="chase-title"
        data-team={batting}
        className="weave bg-field px-4 pt-8 pb-7 text-on sm:px-6"
      >
        <h2 id="chase-title" className="heading">
          {early ? `${batting} have` : 'Projected at current rate'}
        </h2>
        <p className="mt-4">
          <span className="sr-only">{early ? `${left} balls left` : projected}</span>
          <FitText text={early ? `${left} BALLS` : String(projected)} size={early ? 28 : 46} />
        </p>
        <p className="mt-4 text-lg">
          {early
            ? `to set ${line.bowling} a target.`
            : `${batting} are scoring ${score.runRate.toFixed(2)} an over.`}
        </p>
      </section>
    );
  }

  const rates = [
    { label: 'Scoring', rate: score.runRate, tone: 'bg-on text-field' },
    { label: 'Need', rate: score.requiredRate ?? 0, tone: 'bg-pop text-on-pop' },
  ];
  const longest = Math.max(9, ...rates.map(({ rate }) => rate));
  return (
    <section
      aria-labelledby="chase-title"
      data-team={batting}
      className="weave overflow-hidden bg-field px-4 pt-8 pb-7 text-on sm:px-6"
    >
      <h2 id="chase-title" className="heading">
        {batting} need
      </h2>
      <p className="mt-4">
        <span className="sr-only">
          {plural(need.runs, 'run')} from {plural(need.balls, 'ball')}
        </span>
        <FitText text={`${need.runs} OFF ${need.balls}`} size={30} />
      </p>
      {/* each bar carries its own length, so the two rates compare without reading them */}
      <ul className="mt-6 -ml-8 grid gap-1.5">
        {rates.map(({ label, rate, tone }) => (
          <li key={label} className="relative h-12">
            <span
              aria-hidden
              className={`lean absolute inset-0 origin-left transition-[scale] duration-500 ease-slam ${tone}`}
              style={{ scale: `${Math.min(1, 0.42 + 0.58 * (rate / longest))} 1` }}
            />
            <span
              className={`relative flex h-full items-center gap-2 pl-8 ${tone} bg-transparent!`}
            >
              <span className="font-semibold">{label}</span>
              <span className="text-2xl big-narrow">{rate.toFixed(2)} an over</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
