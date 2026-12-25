import type { CSSProperties, ReactNode } from 'react';
import ball from '@/kit/ball-large.webp';
import { Cloth, Light } from './Cloth';
import { Sewn } from './Sewn';
import { TopBar } from './TopBar';

/** A page with nothing on it but a dropped ball: a sewn word, a line, and a way out. */
export function Dropped(props: { title?: string; line: string; children: ReactNode }) {
  const { title = 'Dropped', line, children } = props;
  return (
    <main className="on-cloth hero dropped">
      <TopBar />
      <Cloth team="HAW" />
      <div className="hero-words wrap">
        <div className="words" style={{ '--letters': title.length } as CSSProperties}>
          <h1 className="sr-only">{title}</h1>
          <Sewn text={title} />
          <p className="mt-6 mb-7 max-w-[26ch] text-[1.375rem] text-balance lg:mt-9 lg:mb-9 lg:text-3xl">
            {line}
          </p>
          {children}
        </div>
      </div>
      <Light />
      <div aria-hidden className="layer">
        {/* lazy, or every page would fetch it: this screen is a part of all of them */}
        <img loading="lazy" src={ball.src} alt="" className="patch" />
      </div>
    </main>
  );
}
