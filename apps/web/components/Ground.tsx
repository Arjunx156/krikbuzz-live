import type { ReactNode } from 'react';

/** The floodlit ground behind the top of a page. Asked for early, since it is the biggest thing on it. */
export function Ground({ children }: { children?: ReactNode }) {
  return (
    <>
      <link
        rel="preload"
        as="image"
        href="/ground-tall.webp"
        media="(max-width: 39.99rem)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href="/ground.webp"
        media="(min-width: 40rem)"
        fetchPriority="high"
      />
      <div aria-hidden className="arena ground">
        {children}
      </div>
    </>
  );
}
