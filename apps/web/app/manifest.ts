import type { MetadataRoute } from 'next';

/** What a phone needs to put the app on its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (name: string, sizes: string, purpose: 'any' | 'maskable') => ({
    src: `/icons/${name}.png`,
    sizes,
    type: 'image/png',
    purpose,
  });
  return {
    id: '/',
    name: 'Krikbuzz Live',
    short_name: 'Krikbuzz',
    description: 'Live cricket, ball by ball.',
    start_url: '/match/demo',
    display: 'standalone',
    background_color: '#1d3fb5',
    theme_color: '#1d3fb5',
    icons: [
      icon('192', '192x192', 'any'),
      icon('512', '512x512', 'any'),
      icon('maskable', '512x512', 'maskable'),
    ],
  };
}
