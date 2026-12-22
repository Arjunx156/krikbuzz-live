'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** "Log in to chat". Brings people back to the page they were on. */
export function LoginButton({ to, quiet = false }: { to: string; quiet?: boolean }) {
  const here = usePathname();
  return (
    <Link
      href={`/login?next=${encodeURIComponent(here)}`}
      className={`button w-full ${quiet ? 'button-quiet' : ''}`}
    >
      Log in to {to}
    </Link>
  );
}
