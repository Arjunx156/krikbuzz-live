import type { Metadata, Viewport } from 'next';
import { Anek_Latin, Anybody } from 'next/font/google';
import type { ReactNode } from 'react';
import { LoadSaved } from '@/components/LoadSaved';
import { SITE_URL } from '@/lib/config';
import './globals.css';

// the width axis is what lets a score stretch and squeeze to fill the screen (lib/type.ts)
const anybody = Anybody({ subsets: ['latin'], axes: ['wdth'], variable: '--font-anybody' });
const anek = Anek_Latin({ subsets: ['latin'], variable: '--font-anek' });

const description =
  'Live cricket you can watch, ball by ball. Every delivery reaches every fan in under a second, and nobody misses one after a dropped connection.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Krikbuzz Live', template: '%s | Krikbuzz Live' },
  description,
  authors: [{ name: 'Arjun Krishnan', url: 'https://github.com/Arjunx156' }],
  creator: 'Arjun Krishnan',
  openGraph: { type: 'website', siteName: 'Krikbuzz Live', title: 'Krikbuzz Live', description },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#1845d6', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${anybody.variable} ${anek.variable}`}>
      <body className="antialiased">
        <LoadSaved />
        {children}
      </body>
    </html>
  );
}
