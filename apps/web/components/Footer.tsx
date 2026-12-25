import Link from 'next/link';
import { REPO_URL } from '@/lib/config';

export function Footer({ home = false }: { home?: boolean }) {
  const link = 'link inline-flex min-h-11 items-center';
  return (
    <footer className="on-cloth woven">
      <div className="wrap flex flex-wrap items-end justify-between gap-x-10 gap-y-3 py-8">
        <div>
          <p className="font-semibold">Engineered by Arjun Krishnan</p>
          <p className="mt-1 text-soft">Every team, player and ball here is made up.</p>
        </div>
        <nav aria-label="More" className="flex flex-wrap gap-x-6">
          {!home && (
            <Link href="/" className={link}>
              All matches
            </Link>
          )}
          <Link href="/status" className={link}>
            Server status
          </Link>
          <a href={REPO_URL} className={link}>
            Code on GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
