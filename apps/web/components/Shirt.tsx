import { surname } from '@/lib/feed';
import { kitOf } from '@/lib/kits';

/** How many letters fit between the shoulders. */
const LETTERS = 11;

/** The back of a shirt. In a match its number is what the player has made today. */
export function Shirt(props: {
  team: string;
  name: string;
  figure: string | number;
  /** Another picture of the same shirt. */
  picture?: string;
}) {
  const { team, name, figure, picture = kitOf(team).shirt.src } = props;
  const back = surname(name);
  // three digits or a bowler's figures have to fit where two digits do
  const size = `${figure}`.length > 2 ? 29 : 40;
  const place = { x: 50, y: 32 + size * 0.76, fontSize: size };
  return (
    <span
      aria-hidden
      className="shirt"
      data-team={team}
      style={{ backgroundImage: `url(${picture})` }}
    >
      <svg viewBox="0 0 100 100">
        <text
          x="50"
          y="29.5"
          className="shirt-name"
          textLength={back.length > LETTERS ? 52 : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {back}
        </text>
        <text {...place} className="shirt-edge">
          {figure}
        </text>
        <text {...place} className="shirt-number">
          {figure}
        </text>
      </svg>
    </span>
  );
}
