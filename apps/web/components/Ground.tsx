import type { ReactNode } from 'react';
import tallPicture from '@/ground/tall.webp';
import widePicture from '@/ground/wide.webp';

/**
 * The ground from above, inside a header with the class `grounds`. scripts/draw-ground.py draws the
 * pictures, and .plate in globals.css puts them in place. Phones get the tall one, and so does
 * everybody else with `tall`. Children are drawn on the grass, where the rope is 100 from the middle.
 */
export function Ground({ tall, children }: { tall?: boolean; children?: ReactNode }) {
  return (
    <div aria-hidden className="ground" data-tall={tall}>
      <div className="plate">
        <picture>
          {!tall && <source media="(min-width: 64rem)" srcSet={widePicture.src} />}
          <img src={tallPicture.src} alt="" fetchPriority="high" />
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
