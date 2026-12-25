import { ballName, type Ball } from '@krikbuzz/shared';
import { useState, type ReactNode } from 'react';
import { whoToWhom } from '@/lib/feed';

/** Which ball it was and what was said about it. */
export function Commentary(props: { ball: Ball; className?: string; children?: ReactNode }) {
  const { ball, className = '', children } = props;
  // an AI's line comes a few seconds after its ball, so room for two lines is kept and nothing jumps
  const [comesLater] = useState(ball.commentary === null);
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="flex items-baseline gap-2 text-sm text-soft">
        <span className="font-semibold tabular-nums">{ballName(ball)}</span>
        {whoToWhom(ball)}
        {ball.commentarySource === 'llm' && (
          <abbr
            title="Written by AI from this ball's data only"
            className="ml-auto font-semibold no-underline"
          >
            AI
          </abbr>
        )}
      </p>
      {children}
      <p className={`text-pretty ${comesLater ? 'min-h-[2lh]' : ''}`}>
        {ball.commentary && <span className="arrive block">{ball.commentary}</span>}
      </p>
    </div>
  );
}
