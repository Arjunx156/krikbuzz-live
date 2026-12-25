import { Badge } from '@/components/Badge';
import type { Side } from '@/lib/feed';
import { nameOf } from '@/lib/teams';
import { Digits } from './Scoreboard';

/** Both sides in the order they bat, each with its own score. */
export const Sides = ({ sides, live = false }: { sides: Side[]; live?: boolean }) => (
  <ul className="grid max-w-md gap-0.5">
    {sides.map(({ team, total, batting }) => (
      <li
        key={team}
        className={`flex min-h-12 items-center gap-3 text-lg whitespace-nowrap xl:min-h-14 xl:text-2xl ${batting ? '' : 'text-soft'}`}
      >
        <Badge team={team} className="w-10" sizes="2.5rem" />
        <span className="title">{nameOf(team)}</span>
        {total ? (
          <>
            <span className="ml-auto num text-[2.5rem] xl:text-[3.25rem]">
              <Digits text={`${total.runs}/${total.wickets}`} live={live} />
            </span>
            <span className="w-8 text-right num text-xl xl:w-11">{total.overs}</span>
          </>
        ) : (
          <span className="ml-auto text-base xl:text-lg">Yet to bat</span>
        )}
      </li>
    ))}
  </ul>
);
