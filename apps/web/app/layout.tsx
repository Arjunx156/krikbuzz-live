import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import type { ReactNode } from 'react';
import { LoadSaved } from '@/components/LoadSaved';
import { SITE_URL } from '@/lib/config';
import './globals.css';

// one family for everything: its width axis goes from narrow score digits to wide headlines
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo' });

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

export const viewport: Viewport = { themeColor: '#12348f', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="antialiased">
        <LoadSaved />
        {children}
      </body>
    </html>
  );
}
