import type { CSSProperties } from 'react';
import { fit } from '@/lib/type';

/**
 * One line of display type that always fills its container. `size` is the letter size as a
 * percentage of the container's width. A letter that changes drops in; the others stay put.
 *
 * It is hidden from screen readers, because split letters get read out one by one. Say the same
 * thing in plain text next to it.
 */
export function FitText({ text, size, still }: { text: string; size: number; still?: boolean }) {
  const { stretch, scale } = fit(text, 100 / size);
  const style = { '--size': size, '--scale': scale, '--stretch': `${stretch}%` } as CSSProperties;
  return (
    <span aria-hidden className="fit block w-full">
      <span className="fit-line" style={style}>
        {[...text].map((letter, i) => (
          <span key={`${i}${letter}`} className="fit-letter">
            <span className={still ? '' : 'slam'} style={{ animationDelay: `${i * 35}ms` }}>
              {letter}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
