import type { Metadata } from 'next';
import { Controls } from '@/components/admin/Controls';

export const metadata: Metadata = { title: 'Match controls', robots: { index: false } };

export default function AdminPage() {
  return <Controls />;
}
