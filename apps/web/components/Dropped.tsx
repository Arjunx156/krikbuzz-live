import type { ReactNode } from 'react';
import { worldOf } from '@/lib/teams';
import { Brand } from './Brand';

/** A page that got away. */
export function Dropped({ line, children }: { line: string; children: ReactNode }) {
  return (
    <main className="arena on-field min-h-svh" style={worldOf('HAW', 'PAN')}>
      <div className="wrap grid min-h-svh grid-rows-[auto_1fr] items-center pb-20">
        <div className="flex min-h-14 items-center lg:min-h-18">
          <Brand />
        </div>
        <div>
          <h1 className="title text-6xl lg:text-9xl">Dropped.</h1>
          <p className="mt-4 mb-8 text-xl lg:text-2xl">{line}</p>
          {children}
        </div>
      </div>
    </main>
  );
}
