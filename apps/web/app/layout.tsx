import type { Metadata, Viewport } from 'next';
import { Special_Gothic, Special_Gothic_Condensed_One } from 'next/font/google';
import type { ReactNode } from 'react';
import { LoadSaved } from '@/components/LoadSaved';
import { SITE_URL } from '@/lib/config';
import './globals.css';

const text = Special_Gothic({ subsets: ['latin'], variable: '--font-text' });
// its narrow cut, for scores and for what is painted on the grass
const numbers = Special_Gothic_Condensed_One({
  subsets: ['latin'],
  weight: '400',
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

export const viewport: Viewport = { themeColor: '#2c4520', viewportFit: 'cover' };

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
