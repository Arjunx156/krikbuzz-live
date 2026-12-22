import type { ReactNode } from 'react';
import { worldOf } from '@/lib/teams';
import { Brand } from './Brand';

/** A page that got away: the ball on the grass, and nobody under it. */
export function Dropped({ line, children }: { line: string; children: ReactNode }) {
  return (
    <main className="photo photo-low min-h-svh" data-kind="four" style={worldOf('PAN')}>
      <div className="wrap grid min-h-svh grid-rows-[auto_1fr]">
        <div className="flex min-h-14 items-center lg:min-h-18">
          <Brand />
        </div>
        <div className="pt-[8svh] lg:self-center lg:pt-0 lg:pb-24">
          <h1 className="score text-[min(8rem,30vw)] lg:text-[15rem]">Dropped</h1>
          <p className="mt-7 mb-7 text-xl lg:mt-10 lg:text-2xl">{line}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
