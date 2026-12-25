'use client';

import { useState } from 'react';
import light from '@/kit/light.webp';
import { kitOf } from '@/lib/kits';

/**
 * The shirt of a team, so close that it fills a header with the class `hero`. When the other side
 * comes in to bat, its cloth is pulled down over the old one. scripts/draw-kit.py draws it all.
 */
export function Cloth({ team }: { team: string }) {
  const [worn, setWorn] = useState([team]);
  if (worn.at(-1) !== team) setWorn([worn.at(-1)!, team]);
  return worn.map((code) => (
    <div key={code} aria-hidden className="cloth" data-team={code}>
      <div className="layer">
        <picture>
          <source media="(max-width: 30rem)" srcSet={kitOf(code).phoneCloth.src} />
          <img src={kitOf(code).cloth.src} alt="" className="plate" fetchPriority="high" />
        </picture>
      </div>
    </div>
  ));
}

/** The light on the folds. It goes on top of the words, so that they look sewn on. */
export const Light = () => (
  <div aria-hidden className="layer light">
    <img src={light.src} alt="" className="plate" />
  </div>
);

/** Where two cloths meet. It runs from corner to corner of the box that its class gives it. */
export const Seam = () => (
  <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="seam">
    {['shade', 'band', 'thread'].map((part) => (
      <line key={part} className={part} x1="1" y1="0" x2="0" y2="1" />
    ))}
  </svg>
);
