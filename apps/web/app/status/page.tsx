import type { Metadata } from 'next';
import { StatusBoard } from '@/components/status/StatusBoard';

export const metadata: Metadata = {
  title: 'Server status',
  description: 'Live numbers from the server that sends out every ball.',
};

export default function StatusPage() {
  return <StatusBoard />;
}
