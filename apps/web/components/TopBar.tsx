import type { ReactNode } from 'react';
import { Brand } from './Brand';

/** The name on the left, and what a page has to offer next to it. */
export const TopBar = ({ children }: { children?: ReactNode }) => (
  <div className="wrap flex min-h-15 flex-none items-center gap-x-5 lg:min-h-[clamp(3.75rem,8svh,4.5rem)] lg:gap-x-9">
    <Brand />
    {children}
  </div>
);
