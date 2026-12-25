import { kitOf } from '@/lib/kits';

/**
 * A team's badge. Always next to the team's name or code, so it says nothing to a screen reader.
 * The class gives its width, and `sizes` repeats that so the browser can take the picture that fits.
 */
export function Badge(props: {
  team: string;
  className: string;
  sizes?: string;
  /** It is on the first screen, so it is fetched at once. The others wait until they are near. */
  first?: boolean;
}) {
  const { team, className, sizes = '2rem', first } = props;
  const { badges } = kitOf(team);
  return (
    <img
      loading={first ? 'eager' : 'lazy'}
      src={badges[1]!.src}
      srcSet={badges.map((badge) => `${badge.src} ${badge.width}w`).join(', ')}
      sizes={sizes}
      alt=""
      className={`aspect-440/506 flex-none ${className}`}
    />
  );
}
