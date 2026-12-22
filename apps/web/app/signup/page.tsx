import type { Metadata } from 'next';
import { Account } from '@/components/auth/Account';

export const metadata: Metadata = { title: 'Sign up' };

export default async function SignupPage({ searchParams }: PageProps<'/signup'>) {
  const { next } = await searchParams;
  return <Account isNew={true} next={typeof next === 'string' ? next : undefined} />;
}
