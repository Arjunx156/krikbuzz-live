import { beadText, type Ball } from '@krikbuzz/shared';
import { outcome } from '@/lib/feed';

/** What colour a ball gets, everywhere it is drawn. */
export function kindOf(ball: Ball): string {
  if (ball.wicket) return 'wicket';
  if (ball.runsBat === 6) return 'six';
  if (ball.runsBat === 4) return 'four';
  if (ball.extra) return 'extra';
  return ball.runsBat === 0 ? 'dot' : 'runs';
}

/** One ball: what it was worth, with a colour for the ones that mattered. */
export function BallTile({ ball, className }: { ball: Ball; className: string }) {
  const text = beadText(ball);
  const kind = kindOf(ball);
  return (
    <span className={`ball num ${className}`} data-kind={kind}>
      {kind === 'dot' ? (
        <i aria-hidden className="size-[0.3em] rounded-full bg-current" />
      ) : (
        <span aria-hidden className={text.length > 1 ? 'text-[0.78em]' : ''}>
          {text}
        </span>
      )}
      <span className="sr-only">{outcome(ball)}</span>
    </span>
  );
}
