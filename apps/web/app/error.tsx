'use client';

import { useEffect } from 'react';
import { Dropped } from '@/components/Dropped';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Dropped line="This page broke while loading.">
      <button type="button" onClick={reset} className="button">
        <span>Try again</span>
      </button>
    </Dropped>
  );
}
