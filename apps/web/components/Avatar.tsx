/** Dark enough for white letters, quiet enough not to look like a four or a wicket. */
const COLOURS = ['#3f5f7f', '#6d4a63', '#2f6560', '#82502f', '#4f5f2c', '#5a5570'];

const hash = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A fan's initials, in a colour that stays theirs. */
export function Avatar({ id, name }: { id: string; name: string }) {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const initials = (first.charAt(0) + (rest.at(-1)?.charAt(0) ?? '')).toUpperCase();
  return (
    <span
      aria-hidden
      className="grid size-9 flex-none place-items-center rounded-full text-sm font-bold text-white"
      style={{ background: COLOURS[hash(id) % COLOURS.length] }}
    >
      {initials}
    </span>
  );
}
