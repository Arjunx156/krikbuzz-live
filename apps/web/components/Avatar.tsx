/** Dark enough for white letters, quiet enough not to look like a four or a wicket. */
const COLOURS = ['#3f5f7f', '#6d4a63', '#2f6560', '#82502f', '#4f5f2c', '#5a5570'];

const hash = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The outline of a shirt, 100 wide and 100 high. */
export const SHIRT =
  'M39.5 5.2Q50 13 60.5 5.2L82 15.4 97.5 40.5 84.6 46.6 79.6 35.5 79.4 94.5Q50 98 20.6 94.5L20.4 35.5 15.4 46.6 2.5 40.5 18 15.4z';

/** A fan's initials on a shirt, in a colour that stays theirs. */
export function Avatar({ id, name }: { id: string; name: string }) {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const initials = (first.charAt(0) + (rest.at(-1)?.charAt(0) ?? '')).toUpperCase();
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="size-10 flex-none">
      <path d={SHIRT} fill={COLOURS[hash(id) % COLOURS.length]} />
      <text x="50" y="65" textAnchor="middle" className="num" fontSize="42" fill="#fff">
        {initials}
      </text>
    </svg>
  );
}
