import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientIp } from '../src/net';

const PROXY = '10.0.0.1';

afterEach(() => vi.unstubAllEnvs());

describe('clientIp', () => {
  it('believes the header that the host sets over one that a visitor can send', () => {
    const headers = { 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '49.37.1.2' };
    expect(clientIp(headers, PROXY)).toBe('49.37.1.2');
  });

  it('takes the name of that header from the environment', () => {
    vi.stubEnv('CLIENT_IP_HEADER', 'client-ip');
    const headers = { 'cf-connecting-ip': '6.6.6.6', 'client-ip': '49.37.1.2' };
    expect(clientIp(headers, PROXY)).toBe('49.37.1.2');
  });

  it.each([
    ['49.37.1.2:51234', '49.37.1.2'],
    ['[2a09:bac1::5]:51234', '2a09:bac1::5'],
    ['2a09:bac1::5', '2a09:bac1::5'],
  ])('is the same visitor on every connection: %s', (sent, address) => {
    expect(clientIp({ 'cf-connecting-ip': sent }, PROXY)).toBe(address);
  });

  it('falls back to the first forwarded address, then to the socket', () => {
    expect(clientIp({ 'x-forwarded-for': '49.37.1.2, 10.0.0.1' }, PROXY)).toBe('49.37.1.2');
    expect(clientIp({}, PROXY)).toBe(PROXY);
  });
});
