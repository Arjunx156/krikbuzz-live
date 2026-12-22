'use client';

import dynamic from 'next/dynamic';

/** The drawing code arrives once the page is up. Nobody has to wait for a picture to read a score. */
export const LazyPortrait = dynamic(() => import('./Portrait').then((file) => file.Portrait), {
  ssr: false,
});
