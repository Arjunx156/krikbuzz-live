import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, ask } from '../lib/api';
import { whoIsPlaying } from '../lib/play';
import { useSession } from '../lib/session';

const guest = { token: 'g', user: { id: '1', email: '', name: 'Gully 27', role: 'fan' as const } };
const fetching = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetching);
  vi.stubGlobal('localStorage', { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() });
  useSession.setState({ session: null });
  fetching.mockReset().mockImplementation(() => Promise.resolve(Response.json(guest)));
});
afterEach(() => vi.unstubAllGlobals());

it('makes one guest, however fast somebody taps, and remembers them', async () => {
  expect(await Promise.all([whoIsPlaying(), whoIsPlaying()])).toEqual([guest, guest]);
  expect(await whoIsPlaying()).toEqual(guest);
  expect(fetching).toHaveBeenCalledTimes(1);
  expect(useSession.getState().session).toEqual(guest);
});

it('leaves a fan who is logged in alone', async () => {
  const me = { ...guest, token: 'mine' };
  useSession.setState({ session: me });
  expect(await whoIsPlaying()).toEqual(me);
  expect(fetching).not.toHaveBeenCalled();
});

it('logs out and says so when a login has run out', async () => {
  useSession.setState({ session: guest });
  fetching.mockResolvedValue(Response.json({ error: 'unauthorized' }, { status: 401 }));
  await expect(ask('demo', 'score?', 'old')).rejects.toMatchObject({ code: 'expired' });
  expect(useSession.getState().session).toBeNull();
});

it('says the server cannot be reached when a request never comes back', async () => {
  fetching.mockRejectedValue(new DOMException('too slow', 'TimeoutError'));
  await expect(whoIsPlaying()).rejects.toBeInstanceOf(ApiError);
});
