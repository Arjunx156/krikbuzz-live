import Link from 'next/link';

export function Brand() {
  return (
    <Link
      href="/"
      className="press inline-flex min-h-11 items-center gap-2.5 title text-xl"
      aria-label="Krikbuzz Live, all matches"
    >
      <span aria-hidden className="stumps">
        <i />
        <i />
        <i />
      </span>
      Krikbuzz
    </Link>
  );
}
