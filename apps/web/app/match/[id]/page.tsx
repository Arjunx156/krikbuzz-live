import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MatchCentre } from '@/components/match/MatchCentre';
import { getMatches } from '@/lib/api';
import { GIVE_UP_AFTER_MS } from '@/lib/config';

type Props = PageProps<'/match/[id]'>;

const findMatch = async (id: string) => {
  const matches = await getMatches(AbortSignal.timeout(GIVE_UP_AFTER_MS)).catch(() => null);
  return { reached: matches !== null, match: matches?.find((m) => m.id === id) ?? null };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return {
    title: id === 'demo' ? 'Live match' : `Match ${id}`,
    description:
      'The live score and every ball as it is bowled, with predictions, fan chat and answers.',
    alternates: { canonical: `/match/${id}` },
  };
}

export default async function MatchPage({ params }: Props) {
  const { id } = await params;
  const { reached, match } = await findMatch(id);
  if (reached && !match) notFound();
  return <MatchCentre matchId={id} summary={match} />;
}
