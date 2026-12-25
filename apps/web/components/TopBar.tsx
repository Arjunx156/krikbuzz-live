import type { ReactNode } from 'react';
import { Brand } from './Brand';

/** The name on the left with links next to it. The controls are on a woven label on the right. */
export const TopBar = ({ links, children }: { links?: ReactNode; children?: ReactNode }) => (
  <div className="wrap flex min-h-15 items-center gap-x-5 lg:min-h-[clamp(3.75rem,8svh,4.5rem)] lg:gap-x-9">
    <Brand />
    {links}
    {children && <div className="label ml-auto flex items-center">{children}</div>}
  </div>
);
