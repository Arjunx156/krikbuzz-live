import type { IncomingHttpHeaders } from 'node:http';

/**
 * The caller's address. A host puts its own proxy in front of us, so every socket comes from there
 * and the real address is in a header. A visitor can send most of those too. Each host has one that
 * its proxy always overwrites: cf-connecting-ip on Render, client-ip on Azure.
 */
export function clientIp(headers: IncomingHttpHeaders, socketAddress = 'unknown'): string {
  const fromProxy = headers[process.env.CLIENT_IP_HEADER ?? 'cf-connecting-ip'];
  const header = [fromProxy, headers['x-forwarded-for']].flat().find(Boolean);
  return withoutPort(header?.split(',')[0]?.trim() || socketAddress);
}

/** Azure adds the port, 1.2.3.4:5678 or [2a09::1]:5678, and that differs for every connection. */
const withoutPort = (address: string) => address.replace(/^(?:\[(.+)\]|([\d.]+)):\d+$/, '$1$2');
