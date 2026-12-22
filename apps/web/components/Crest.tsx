import { crestOf } from '@/lib/teams';

/** A team's badge. Always next to the team's name, so it says nothing to a screen reader. */
export function Crest({ team, className }: { team: string; className: string }) {
  return <img src={crestOf(team)} alt="" width={384} height={384} className={className} />;
}
