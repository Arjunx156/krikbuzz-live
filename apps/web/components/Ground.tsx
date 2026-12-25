import type { ReactNode } from 'react';
import large from '@/kit/ground.webp';
import small from '@/kit/ground-small.webp';

/**
 * The ground from above as a tufted patch, sewn onto the cloth of a header with the class `hero`.
 * scripts/draw-patch.py draws it. Children are sewn onto the grass, where the rope is 100 from the
 * middle.
 */
export function Ground({ className = '', children }: { className?: string; children?: ReactNode }) {
  return (
    <div aria-hidden className={`layer ${className}`}>
      <div className="patch">
        <picture>
          <source media="(max-width: 63.99rem)" srcSet={small.src} />
          <img
            src={small.src}
            srcSet={`${small.src} ${small.width}w, ${large.src} ${large.width}w`}
            sizes="34vw"
            alt=""
          />
        </picture>
        {children && (
          <svg viewBox="-112 -112 224 224">
            {/* the pitch does not run straight up and down in the picture */}
            <g transform="rotate(24)">{children}</g>
          </svg>
        )}
      </div>
    </div>
  );
}
