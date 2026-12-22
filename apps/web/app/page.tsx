import type { Metadata } from 'next';
import { Footer } from '@/components/Footer';
import { Matches } from '@/components/home/Matches';
import { getMatches } from '@/lib/api';
import { GIVE_UP_AFTER_MS } from '@/lib/config';

export const metadata: Metadata = { alternates: { canonical: '/' } };
// the score is different on every visit
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const matches = await getMatches(AbortSignal.timeout(GIVE_UP_AFTER_MS)).catch(() => null);
  return (
    <>
      <main>
        <Matches first={matches} />
      </main>
      <Footer />
    </>
  );
}
