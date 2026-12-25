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
  const facts = Object.entries(result as object).filter(([, value]) => inline(value) !== '');
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
      {facts.map(([name, value]) => (
        <Fragment key={name}>
          <dt className="text-soft">{words(name)}</dt>
          <dd className="min-w-0 text-right tabular-nums">{inline(value)}</dd>
        </Fragment>
      ))}
    </dl>
  );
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
