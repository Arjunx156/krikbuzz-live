import { Fragment } from 'react';
import type { Answer } from '@/lib/api';

/** What was looked up to answer, so nobody has to take the answer on trust. */
export function Working({ answer: { sources, asOf } }: { answer: Answer }) {
  if (sources.length === 0) return null;
  return (
    // it opens at the bottom of the list, where nobody would see what is in it
    <details
      onToggle={({ currentTarget: box }) => box.open && box.scrollIntoView({ block: 'nearest' })}
    >
      <summary className="link flex min-h-11 cursor-pointer items-center text-[0.9375rem]">
        Show your working
      </summary>
      <ul className="grid gap-4 rounded-lg bg-tint p-4 text-[0.9375rem]">
        {sources.map(({ tool, result }, i) => (
          <li key={i}>
            <p className="font-semibold">{words(tool.replace(/^get_/, ''))}</p>
            <Facts of={result} />
          </li>
        ))}
        {asOf && <li className="text-soft">As of ball {asOf}</li>}
      </ul>
    </details>
  );
}

type Named = Record<string, unknown>;
const isNamed = (value: unknown): value is Named =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whatever a lookup returned: a list of players, or one set of named facts. */
function Facts({ of: result }: { of: unknown }) {
  if (Array.isArray(result)) {
    return (
      <ul className="mt-1 grid gap-1 text-soft">
        {result.map((row, i) => (
          <li key={i}>{inline(row)}</li>
        ))}
      </ul>
    );
  }
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
      <Rows of={result as Named} />
    </dl>
  );
}

/** One row for each fact. A set inside a set, like a player's batting, has rows of its own. */
function Rows({ of: facts, under = {} }: { of: Named; under?: Named }) {
  /** Whose batting it is has been said above it. */
  const isSaid = (name: string, value: unknown) =>
    under[name] === value || (name === 'player' && under.name === value);
  return Object.entries(facts).map(([name, value]) => {
    if (inline(value) === '' || isSaid(name, value)) return null;
    if (isNamed(value)) {
      return (
        <Fragment key={name}>
          <dt className="col-span-2 mt-2.5 font-semibold">{words(name)}</dt>
          <Rows of={value} under={facts} />
        </Fragment>
      );
    }
    const lines = Array.isArray(value) && value.some(isNamed) ? value : [value];
    return (
      <Fragment key={name}>
        <dt className="text-soft">{words(name)}</dt>
        <dd className="min-w-0 text-right text-pretty tabular-nums">
          {lines.map((line, i) => (
            <span key={i} className="block">
              {inline(line)}
            </span>
          ))}
        </dd>
      </Fragment>
    );
  });
}

/** "strikeRate" and "top_scorer" to "Strike rate" and "Top scorer". */
function words(name: string): string {
  const spaced = name.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1');
  return spaced[0]!.toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Any value on one line, with a name in front of each number: "Ravi Menon, runs 48, balls 31". */
function inline(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return `${value}`;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) return value.map(inline).join(', ');
  return Object.entries(value ?? {})
    .map(([name, part]) =>
      typeof part === 'number' ? `${words(name).toLowerCase()} ${part}` : inline(part),
    )
    .filter(Boolean)
    .join(', ');
}
