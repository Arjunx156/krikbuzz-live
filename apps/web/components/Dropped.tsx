import type { ReactNode } from 'react';
import { Ground } from './Ground';
import { TopBar } from './TopBar';

/** A page with nothing on it but an empty ground: a few painted words, a line, and a way out. */
export function Dropped(props: { title?: string; line: string; children: ReactNode }) {
  const { title = 'Dropped', line, children } = props;
  return (
    <main className="home-screen on-grass grounds min-h-svh [--room:15rem] lg:min-h-(--high)">
      <TopBar />
      <div className="wrap flex-none pt-[4svh] pb-6 lg:pt-[20svh]">
        <div className="words">
          <h1 className="painted text-[min(11rem,100cqw/3.3)]">{title}</h1>
          <p className="mt-5 mb-6 max-w-[30ch] text-lg text-pretty lg:text-2xl">{line}</p>
          {children}
        </div>
      </div>
      <Ground />
    </main>
  );
}
