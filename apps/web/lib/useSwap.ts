import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useStill } from './prefs';

/**
 * When the children of a list change places, slides each one from where it was to where it is now
 * (the FLIP trick: measure before, measure after, animate the difference). Children need data-key.
 */
export function useSwap(order: string): RefObject<HTMLUListElement | null> {
  const list = useRef<HTMLUListElement>(null);
  const places = useRef(new Map<string, number>());
  const still = useStill();

  useLayoutEffect(() => {
    const now = new Map<string, number>();
    for (const child of list.current?.children ?? []) {
      const item = child as HTMLElement;
      const key = item.dataset.key!;
      const was = places.current.get(key);
      now.set(key, item.offsetLeft);
      if (was === undefined || was === item.offsetLeft || still) continue;
      // they pass each other mid-pitch, so one goes over the other
      const over = was < item.offsetLeft;
      item.animate(
        [
          { transform: `translateX(${was - item.offsetLeft}px)`, zIndex: over ? 1 : 0 },
          { transform: 'none', zIndex: over ? 1 : 0 },
        ],
        { duration: 460, easing: 'cubic-bezier(0.7, 0, 0.2, 1)' },
      );
    }
    places.current = now;
  }, [order, still]);

  return list;
}
