'use client';

import { useRef, useState } from 'react';
import { overIsDone, spoken } from '@/lib/feed';
import { useOnBall } from '@/lib/match';
import { usePrefs } from '@/lib/prefs';

const EVERY_MS = 15_000;

/** Tells a screen reader the big moments at once and the score at most every 15 seconds. */
export function Announcer() {
  const { announceAll, buzz } = usePrefs();
  const [text, setText] = useState('');
  const lastSpokeAt = useRef(0);

  useOnBall((ball) => {
    if (ball.wicket && buzz) navigator.vibrate?.(30);
    const matters = ['four', 'six', 'wicket'].includes(ball.event) || overIsDone(ball);
    const due = Date.now() - lastSpokeAt.current > EVERY_MS;
    if (!announceAll && !matters && !due) return;
    lastSpokeAt.current = Date.now();
    setText(spoken(ball));
  });

  return (
    <p role="status" aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
