import type { Metadata } from 'next';
import { Account } from '@/components/auth/Account';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next } = await searchParams;
  return <Account isNew={false} next={typeof next === 'string' ? next : undefined} />;
}
