'use client';

import { createElement, useSyncExternalStore, type ComponentProps } from 'react';

type Component = typeof import('./Play').Play;

let play: Component | null = null;
const waiting = new Set<() => void>();

/** The drawing code is big, so the score doesn't wait for it. */
export async function loadPlay(): Promise<void> {
  play ??= (await import('./Play')).Play;
  waiting.forEach((tell) => tell());
}

function subscribe(tell: () => void) {
  waiting.add(tell);
  void loadPlay();
  return () => void waiting.delete(tell);
}

/**
 * The drawn half of the stage, or nothing until it has arrived. The poster page loads it ahead of
 * time, so a match opened from there has its players in the very first picture.
 */
export function LazyPlay(props: ComponentProps<Component>) {
  const ready = useSyncExternalStore(
    subscribe,
    () => play,
    () => null,
  );
  return ready && createElement(ready, props);
}
