import type { ReactNode } from 'react';
import { Brand } from './Brand';
import { Ground } from './Ground';

/** A page that got away: an empty ground. */
export function Dropped({ line, children }: { line: string; children: ReactNode }) {
  return (
    <main className="keep-shade on-grass relative isolate">
      <Ground />
      <div className="wrap min-h-svh">
        <div className="flex min-h-15 items-center lg:min-h-18">
          <Brand />
        </div>
        <div className="pt-[7svh] lg:pt-[24svh]">
          <h1 className="painted text-[min(8rem,31vw)] lg:text-[12rem]">Dropped</h1>
          <p className="mt-6 mb-6 title text-2xl lg:text-3xl">{line}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
