import Link from 'next/link';

/** The name, with the stroke from "142/3" where a logo would be. */
export function Brand() {
  return (
    <Link
      href="/"
      transitionTypes={['nav-back']}
      className="press inline-flex min-h-11 items-center gap-2 big text-xl"
      aria-label="Krikbuzz Live, all matches"
    >
      <span aria-hidden className="lean h-5 w-2 bg-pop" />
      Krikbuzz
    </Link>
  );
}
