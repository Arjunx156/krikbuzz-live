import { expect, test } from '@playwright/test';
import { WebSocket } from 'ws';

test('anyone can watch, and the score keeps moving', async ({ page }) => {
  await page.goto('/match/demo');
  await expect(page.getByRole('banner').getByRole('button', { name: /^Live/ })).toBeVisible();
  // what a screen reader hears, because the big score is a drawing
  const score = page.getByText(/^\d+ for \d+ after \d+\.\d overs$/);
  const before = await score.textContent();
  await expect(score).not.toHaveText(before!);
});

test('after a dropped connection the missed balls come first', async ({ page, request }) => {
  // the test sits between the page and the server, so it sees every ball and can cut the line
  const seqs: number[] = [];
  let matches = '';
  let down = false;
  let cut = () => {};
  await page.routeWebSocket(/\/ws\?/, (socket) => {
    if (down) return void socket.close();
    matches = new URL('/api/matches', socket.url().replace(/^ws/, 'http')).href;
    const server = socket.connectToServer();
    server.onMessage((text) => {
      // sent while the line was being cut, so the page never gets it
      if (down) return;
      const message = JSON.parse(String(text)) as { type: string; seq: number };
      if (message.type === 'ball') seqs.push(message.seq);
      socket.send(text);
    });
    cut = () => void Promise.all([socket.close(), server.close()]);
  });
  const newest = async () => {
    const body = (await (await request.get(matches)).json()) as {
      matches: { id: string; lastSeq: number }[];
    };
    return body.matches.find(({ id }) => id === 'demo')!.lastSeq;
  };

  await page.goto('/match/demo');
  await expect.poll(() => seqs.length).toBeGreaterThan(0);

  down = true;
  cut();
  const last = seqs.at(-1)!;
  await expect(page.getByRole('button', { name: /^Reconnecting/ })).toBeVisible();
  await expect.poll(newest).toBeGreaterThan(last + 2);

  down = false;
  await expect(page.getByRole('button', { name: /^Catching up/ })).toBeVisible();
  await expect.poll(() => seqs.at(-1)).toBeGreaterThan(last + 3);
  // every ball, once, and in order
  expect(seqs).toEqual(seqs.map((_, i) => seqs[0]! + i));
});

test('the API answers at the address of the site too', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(await health.json()).toEqual({ status: 'ok' });
  const wrong = await request.post('/api/auth/login', { data: {} });
  expect(wrong.status()).toBe(400);
});

test('the WebSocket answers at the address of the site too', async ({ request, baseURL }) => {
  test.skip(!process.env.BASE_URL, 'only Vercel can open a socket for a Next.js route');
  const answer = await request.get('/api/matches');
  const { matches } = (await answer.json()) as { matches: { id: string; lastSeq: number }[] };
  const since = matches.find(({ id }) => id === 'demo')!.lastSeq - 5;
  const socket = new WebSocket(`${baseURL!.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
  const seqs: number[] = [];
  socket.on('message', (data: Buffer) => {
    const message = JSON.parse(data.toString()) as { type: string; seq: number };
    if (message.type === 'ball') seqs.push(message.seq);
  });
  // five that were missed and two live ones
  await expect.poll(() => seqs.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(7);
  socket.close();
  expect(seqs).toEqual(seqs.map((_, i) => since + 1 + i));
});
