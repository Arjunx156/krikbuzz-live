import type { ReactNode } from 'react';
import mid from '@/ground/mid.webp';
import tall from '@/ground/tall.webp';
import wide from '@/ground/wide.webp';

/**
 * The ground from above, behind whatever it is put in. scripts/draw-ground.py draws the pictures.
 * There is a tall, a middle and a wide one, and .plate in globals.css knows where the middle of the ground is on each. Children are drawn on
 * the grass in a box where the rope is 100 away from the middle.
 */
export function Ground({ children }: { children?: ReactNode }) {
  return (
    <div aria-hidden className="ground">
      <div className="plate">
        <picture>
          <source media="(min-width: 64rem)" srcSet={wide.src} />
          <source media="(min-width: 40rem)" srcSet={mid.src} />
          <img src={tall.src} width={860} height={1190} alt="" fetchPriority="high" />
        </picture>
        {children && (
          <svg viewBox="-100 -100 200 200">
            {/* the pitch does not run straight up and down in the pictures */}
            <g transform="rotate(24)">{children}</g>
          </svg>
        )}
      </div>
    </div>
  );
}
