'use client';

import { TEAM_NAMES, type MatchSummary } from '@krikbuzz/shared';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { FitText } from '@/components/FitText';
import { Menu } from '@/components/Menu';
import { ScoreShift, StageShift } from '@/components/StageShift';
import { worldOf } from '@/lib/teams';
import { Duel } from './Duel';

function headline({ status, result, score, battingTeam }: MatchSummary): string {
  if (result) return result;
  if (status === 'scheduled') return 'Toss soon';
  if (score.target === null) return `${battingTeam} are batting first.`;
  return `${battingTeam} need ${Math.max(0, score.target - score.runs)} off ${score.ballsLeft}.`;
}

/**
 * One match as a fixture poster. The line between the teams is the stroke in "142/3". Opening it
 * turns the poster into the match itself, so the page never seems to change.
 */
export function Poster({ match, first }: { match: MatchSummary; first: boolean }) {
  const { id, teams, battingTeam, score } = match;
  const bowling = battingTeam === teams.a ? teams.b : teams.a;
  const name = (code: string) => TEAM_NAMES[code] ?? code;

  return (
    <StageShift matchId={id}>
      <article
        className="poster bg-field text-on"
        style={worldOf(battingTeam, bowling)}
        aria-labelledby={`poster-${id}`}
      >
        <div aria-hidden data-team={battingTeam} className="poster-home weave" />
        <div aria-hidden data-team={bowling} className="poster-away weave bg-away" />
        {first && (
          <div className="poster-bar">
            <Brand />
            <div className="text-on-away">
              <Menu />
            </div>
          </div>
        )}
        <h2 id={`poster-${id}`} className="sr-only">
          {name(battingTeam)} against {name(bowling)}
        </h2>

        <div className="poster-home-text">
          <FitText key={battingTeam} text={battingTeam} size={46} />
          <ScoreShift matchId={id}>
            <p className="poster-score w-max big-narrow">
              {score.runs}/{score.wickets}
            </p>
          </ScoreShift>
          <p className="poster-small mt-2">{score.overs} overs</p>
        </div>
        <div className="poster-away-text text-on-away">
          <FitText key={bowling} text={bowling} size={55.7} />
          {score.target !== null && <p className="poster-score big-narrow">{score.target - 1}</p>}
          <p className="poster-small mt-2">{score.target === null ? 'bowling first' : 'to beat'}</p>
        </div>

        <Duel match={match} bowling={bowling} />

        {/* the whole poster is the link, so anywhere you tap opens the match */}
        <Link
          href={`/match/${id}`}
          transitionTypes={['nav-forward']}
          className="poster-link text-on-away"
        >
          {/* two short lines on a phone, clear of the batter's front foot */}
          <span className="poster-small -mr-2 max-w-[8em] text-right text-balance landscape:max-w-[14em]">
            {headline(match)}
          </span>
          <span className="button">
            <span>Watch live</span>
          </span>
        </Link>
      </article>
    </StageShift>
  );
}
