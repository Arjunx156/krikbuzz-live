import Link from 'next/link';
import { REPO_URL } from '@/lib/config';

export function Footer() {
  const link = 'inline-flex min-h-11 items-center underline underline-offset-4';
  return (
    <footer className="bg-ink px-4 py-6 text-sheet sm:px-6">
      <p className="font-semibold">Engineered by Arjun Krishnan</p>
      <p className="mt-1 text-[0.9375rem]">
        Every team, player and ball here is made up by our simulator.
      </p>
      <nav aria-label="More" className="mt-2 flex flex-wrap gap-x-6">
        <Link href="/" transitionTypes={['nav-back']} className={link}>
          All matches
        </Link>
        <a href={REPO_URL} className={link}>
          Code on GitHub
        </a>
      </nav>
    </footer>
  );
}
