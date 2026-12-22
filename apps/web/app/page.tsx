import type { Metadata } from 'next';
import { Footer } from '@/components/Footer';
import { Posters } from '@/components/home/Posters';
import { getMatches } from '@/lib/api';

export const metadata: Metadata = { alternates: { canonical: '/' } };
// the score is different on every visit
export const dynamic = 'force-dynamic';

/** The browser takes over if the server is slow to answer. */
const GIVE_UP_AFTER_MS = 2_500;

export default async function HomePage() {
  const matches = await getMatches(AbortSignal.timeout(GIVE_UP_AFTER_MS)).catch(() => null);
  return (
    <>
      <main>
        <h1 className="sr-only">Live cricket, ball by ball</h1>
        <Posters first={matches} />
      </main>
      <Footer />
    </>
  );
}
