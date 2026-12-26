import type { IncomingHttpHeaders } from 'node:http';

/**
 * The caller's address. A host puts its own proxy in front of us, so every socket comes from there
 * and the real address is in a header. Each host has one that its proxy always sets itself, which
 * makes it the harder one to fake: cf-connecting-ip on Render, x-client-ip on Azure.
 */
export function clientIp(headers: IncomingHttpHeaders, socketAddress = 'unknown'): string {
  const fromProxy = headers[process.env.CLIENT_IP_HEADER ?? 'cf-connecting-ip'];
  const header = [fromProxy, headers['x-forwarded-for']].flat().find(Boolean);
  return header?.split(',')[0]?.trim() || socketAddress;
}
