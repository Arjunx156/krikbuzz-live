import type { Ball } from '@krikbuzz/shared';
import { beadText, outcome } from '@/lib/feed';

function kindOf(ball: Ball): string {
  if (ball.wicket) return 'wicket';
  if (ball.runsBat === 6) return 'six';
  if (ball.runsBat === 4) return 'four';
  if (ball.extra) return 'extra';
  return ball.runsBat === 0 ? 'dot' : 'runs';
}

/** One ball: what it was worth, dyed for the ones that mattered. */
export function BallTile({ ball, className }: { ball: Ball; className: string }) {
  const text = beadText(ball);
  return (
    <span className={`ball num ${className}`} data-kind={kindOf(ball)}>
      <span aria-hidden className={text.length > 1 ? 'text-[0.78em]' : ''}>
        {text}
      </span>
      <span className="sr-only">{outcome(ball)}</span>
    </span>
  );
}
