import { ViewTransition, type ReactNode } from 'react';

/**
 * The page shift. A match's poster and its stage carry the same name, so the browser treats them as
 * one thing that changes shape: the poster wipes away along the slash and the match is already
 * there behind it. Going back plays it the other way round. The animation itself is in globals.css.
 */
export function StageShift({ matchId, children }: { matchId: string; children: ReactNode }) {
  return (
    <ViewTransition
      name={`stage-${matchId}`}
      share={{ 'nav-back': 'stage-back', default: 'stage' }}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}

/** The score flies from its place on the poster to its place on the stage. */
export function ScoreShift({ matchId, children }: { matchId: string; children: ReactNode }) {
  return (
    <ViewTransition name={`score-${matchId}`} share="score" default="none">
      {children}
    </ViewTransition>
  );
}
