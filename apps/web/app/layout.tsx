import type { Metadata, Viewport } from 'next';
import { Saira_Extra_Condensed, Special_Gothic } from 'next/font/google';
import type { ReactNode } from 'react';
import { LoadSaved } from '@/components/LoadSaved';
import { SITE_URL } from '@/lib/config';
import './globals.css';

const text = Special_Gothic({ subsets: ['latin'], variable: '--font-text' });
// as narrow as the numbers on a shirt: 800 is sewn on, and 600 is for every other number
const numbers = Saira_Extra_Condensed({
  subsets: ['latin'],
  weight: ['600', '800'],
  variable: '--font-numbers',
});

const description =
  'Follow live cricket, ball by ball. Every delivery reaches every fan in under a second, and nobody misses one after a dropped connection.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Krikbuzz Live', template: '%s | Krikbuzz Live' },
  description,
  authors: [{ name: 'Arjun Krishnan', url: 'https://github.com/Arjunx156' }],
  creator: 'Arjun Krishnan',
  openGraph: { type: 'website', siteName: 'Krikbuzz Live', title: 'Krikbuzz Live', description },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#1d3fb5', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // the last one tells Next.js to jump, not glide, to the top of a new page
    <html
      lang="en"
      className={`${text.variable} ${numbers.variable}`}
      data-scroll-behavior="smooth"
    >
      <body className="antialiased">
        <LoadSaved />
        {children}
      </body>
    </html>
  );
}
