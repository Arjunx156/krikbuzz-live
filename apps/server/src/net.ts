import type { IncomingHttpHeaders } from 'node:http';

/**
 * The caller's address. Behind Render every socket comes from its proxy, so the real address is
 * in a header. Cloudflare sets cf-connecting-ip itself, which makes it the harder one to fake.
 */
export function clientIp(headers: IncomingHttpHeaders, socketAddress = 'unknown'): string {
  const header = [headers['cf-connecting-ip'], headers['x-forwarded-for']].flat().find(Boolean);
  return header?.split(',')[0]?.trim() || socketAddress;
}
