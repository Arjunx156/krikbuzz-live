import type { Metadata } from 'next';
import { Ticket } from '@/components/auth/Ticket';

export const metadata: Metadata = { title: 'Sign up' };

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const { next } = await searchParams;
  return <Ticket isNew={true} next={typeof next === 'string' ? next : undefined} />;
}
