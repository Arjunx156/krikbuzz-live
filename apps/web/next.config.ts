import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
const dev = process.env.NODE_ENV === 'development';

const csp = [
  "default-src 'self'",
  // Next hydrates from inline scripts, and its dev server also needs eval
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${api} ${api.replace(/^http/, 'ws')}${dev ? ' ws://localhost:3000' : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const config: NextConfig = {
  // the shared package is plain TypeScript, so Next has to compile it
  transpilePackages: ['@krikbuzz/shared'],
  poweredByHeader: false,
  // no generated instruction files in the repo
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The page talks to the API directly. This is for anybody who only has the address of the site.
  // A rewrite does not pass a socket on, so that has a route of its own in app/ws.
  rewrites: () => Promise.resolve([{ source: '/api/:path*', destination: `${api}/api/:path*` }]),
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self)' },
        ],
      },
    ]),
};

export default config;
