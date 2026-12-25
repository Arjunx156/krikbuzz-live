import { afterEach, expect, it, vi } from 'vitest';
import { getSnapshot } from '../lib/api';

afterEach(() => vi.unstubAllGlobals());

const answerWith = (body: BodyInit, status = 200) =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status })));

/** The connection breaks after the first half of the answer. */
const halfAnAnswer = () =>
  new ReadableStream({
    pull(answer) {
      answer.enqueue(new TextEncoder().encode('{"match":{"id":"demo"},"ba'));
      answer.error(new DOMException('The operation timed out.', 'TimeoutError'));
    },
  });

it('does not take half an answer for a match', async () => {
  answerWith(halfAnAnswer());
  await expect(getSnapshot('demo')).rejects.toMatchObject({ status: 0, code: 'unreachable' });
});

it('does not take a page of some other server for a match', async () => {
  // the login page of a hotel, for example
  answerWith('<!doctype html><title>Welcome to our wifi</title>');
  await expect(getSnapshot('demo')).rejects.toMatchObject({ status: 0, code: 'unreachable' });
});

it('still says what kind of problem it was when the reason is not JSON', async () => {
  answerWith('<h1>Bad gateway</h1>', 502);
  await expect(getSnapshot('demo')).rejects.toMatchObject({ status: 502, code: 'unknown' });
});
