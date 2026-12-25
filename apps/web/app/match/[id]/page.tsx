import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { preconnect } from 'react-dom';
import { MatchCentre } from '@/components/match/MatchCentre';
import { getSnapshot, type ApiError } from '@/lib/api';
import { API_URL, GIVE_UP_AFTER_MS } from '@/lib/config';

type Props = PageProps<'/match/[id]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return {
    title: id === 'demo' ? 'Live match' : `Match ${id}`,
    description:
      'The live score and every ball as it is bowled, with predictions, fan chat and answers.',
    alternates: { canonical: `/match/${id}` },
  };
}

/** The whole match so far is in the page itself, so it can be read before any script has run. */
export default async function MatchPage({ params }: Props) {
  const { id } = await params;
  preconnect(API_URL, { crossOrigin: 'anonymous' });
  const found = await getSnapshot(id, AbortSignal.timeout(GIVE_UP_AFTER_MS)).catch(
    (error: ApiError) => error,
  );
  if (!(found instanceof Error)) return <MatchCentre matchId={id} snapshot={found} />;
  if (found.status === 404) notFound();
  // the browser keeps trying by itself
  return <MatchCentre matchId={id} snapshot={null} />;
}
