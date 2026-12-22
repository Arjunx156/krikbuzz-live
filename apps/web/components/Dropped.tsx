'use client';

import type { ReactNode } from 'react';
import { worldOf } from '@/lib/teams';
import { usePageColour } from '@/lib/usePageColour';
import { Brand } from './Brand';
import { FitText } from './FitText';
import { LazyPortrait } from './LazyPortrait';

/** A page that got away. The O falls out of the word and bounces. */
export function Dropped({ line, children }: { line: string; children: ReactNode }) {
  usePageColour('PAN');
  return (
    <main
      data-team="PAN"
      className="dropped weave grid min-h-svh content-between overflow-hidden bg-field p-4 pt-1 pb-10 text-on sm:p-6 sm:pt-1"
      style={worldOf('PAN', 'HAW')}
    >
      <Brand />
      <div>
        <h1 className="sr-only">Dropped. {line}</h1>
        <FitText text="DROPPED" size={26} />
      </div>
      <div className="relative z-10 max-w-md">
        <p aria-hidden className="mb-5 text-xl font-semibold">
          {line}
        </p>
        {children}
      </div>
      <LazyPortrait
        role="fielder"
        team="HAW"
        name="Rohan"
        pose="despair"
        from={-0.12}
        to={2.05}
        className="absolute right-2 bottom-0 h-[34svh] w-[17svh] sm:right-[12vw] sm:h-[42svh] sm:w-[21svh]"
      />
    </main>
  );
}
