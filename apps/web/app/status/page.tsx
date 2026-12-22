import type { Metadata } from 'next';
import { StatusBoard } from '@/components/status/StatusBoard';
import { getStatus } from '@/lib/api';
import { GIVE_UP_AFTER_MS } from '@/lib/config';

export const metadata: Metadata = {
  title: 'Server status',
  description: 'Live numbers from the server that sends out every ball.',
  alternates: { canonical: '/status' },
};
// the numbers are different on every visit
export const dynamic = 'force-dynamic';

export default async function StatusPage() {
  const status = await getStatus(AbortSignal.timeout(GIVE_UP_AFTER_MS)).catch(() => null);
  return <StatusBoard first={status} />;
}
