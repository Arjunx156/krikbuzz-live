import type { ReactNode } from 'react';

/**
 * A block leaning at the angle of the stroke in "142/3". Tiles, straps and buttons all use it, so
 * the whole page shares one shape. Only the block leans; the text inside stays upright.
 */
export function Slab({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`lean inline-flex items-center ${className}`}>
      <span className="lean-back">{children}</span>
    </span>
  );
}
