import { expect, test } from '@playwright/test';

test('the scorecard opens without a connection', async ({ page, context }) => {
  await page.goto('/match/demo');
  await expect(page.getByRole('banner').getByRole('button', { name: /^Live/ })).toBeVisible();
  // the page has been kept, and so has the match that is on it
  await page.waitForFunction(async () => (await caches.match('/match/demo')) !== undefined);
  await page.waitForFunction(() => localStorage.getItem('kbz_match_demo') !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeVisible();
  await expect(page.getByText(/^\d+ for \d+ after \d+\.\d overs$/)).toHaveCount(1);

  // the list of matches needs a connection, so the brand name leads back to this one
  const opened = page.waitForEvent('load');
  await page
    .getByRole('banner')
    .getByRole('link', { name: /all matches$/ })
    .click();
  await opened;
  await expect(page).toHaveURL(/\/match\/demo$/);
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('banner').getByRole('button', { name: /^Live/ })).toBeVisible();
});
