import Link from 'next/link';
import { Dropped } from '@/components/Dropped';

export default function NotFound() {
  return (
    <Dropped line="That page isn't here.">
      <Link href="/match/demo" className="button">
        <span>Back to the match</span>
      </Link>
    </Dropped>
  );
}
