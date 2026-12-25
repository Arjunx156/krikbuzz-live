import { useId } from 'react';

/** How a sewn number is built up, from the cloth to the top. Each has its own rule in globals.css. */
const LAYERS = ['backing', 'edge', 'thread', 'gap', 'rim', 'twill', 'stitch'];

/**
 * Letters cut out of white twill and sewn onto the cloth, as tall as the font size says. `small` is
 * what comes after them in a smaller size. It is a drawing, so say the same thing in words nearby.
 */
export function Sewn({
  text,
  small,
  className = '',
}: {
  text: string;
  small?: string;
  className?: string;
}) {
  const twill = useId();
  const wide = text.length * 40 + (small?.length ?? 0) * 26;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${wide} 78`}
      className={`sewn ${className}`}
      style={{ width: `${wide / 100}em` }}
    >
      <pattern
        id={twill}
        width="2.2"
        height="2.2"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <path d="M0 0h2.2v2.2H0z" fill="#fff" />
        <path d="M0 0h.7v2.2H0z" fill="#ebe8dd" />
      </pattern>
      {LAYERS.map((layer) => (
        <text
          key={layer}
          x="4"
          y="76"
          className={layer}
          fill={layer === 'twill' ? `url(#${twill})` : 'none'}
        >
          {text}
          {small && (
            // some room after the slash of a score, or "/1" looks like an n
            <tspan dx="3 9" className="sewn-small">
              {small}
            </tspan>
          )}
        </text>
      ))}
    </svg>
  );
}

/** The edge of a patch, with thread sewn all the way round it. It goes in a box with a position. */
export const Overlock = () => (
  <svg aria-hidden className="overlock">
    <rect className="edge" />
    <rect className="thread" />
    <rect className="stitch" />
  </svg>
);
