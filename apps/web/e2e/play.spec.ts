import { expect, test } from '@playwright/test';

const REFUSAL = "I can only answer from this match's data, and it doesn't cover that.";

test('a new fan can predict, chat and ask without a form', async ({ page, isMobile }) => {
  /** A phone shows one section at a time. A laptop shows them all. */
  const open = async (section: string) => {
    if (isMobile) await page.getByRole('button', { name: section, exact: true }).click();
  };
  await page.goto('/match/demo');

  await open('Predict');
  // enough balls left to do it before the over starts
  await expect(page.getByText(/^Locks in about [3-6] balls/)).toBeVisible();
  const boxes = page.getByRole('group', { name: /^Runs in over/ });
  await boxes.getByRole('button', { name: '6-10' }).click();
  await page.getByRole('button', { name: 'Confirm 6-10' }).click();
  await expect(page.getByText('Your prediction is in: 6-10.')).toBeVisible();
  // once each, and it cannot be changed
  await expect(boxes.getByRole('button', { name: '0-5' })).toBeDisabled();

  await open('Chat');
  const message = page.getByLabel('Message', { exact: true });
  // no two runs may say the same, and on the live site other fans read this
  const line = `Hello from seat ${Date.now() % 100_000}`;
  await message.fill(line);
  await message.press('Enter');
  const messages = page.getByRole('log', { name: 'Messages' });
  await expect(messages.getByText(line, { exact: true })).toBeVisible();
  await message.fill('Tickets at www.example.com');
  await message.press('Enter');
  await expect(page.getByText("Not sent: links aren't allowed in chat.")).toBeVisible();

  await open('Ask');
  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  await page.getByText('Show your working').click();
  await expect(page.getByText(/^As of ball \d+\.\d$/)).toBeVisible();
  const question = page.getByLabel('Your question');
  await question.fill('Who will win?');
  await question.press('Enter');
  await expect(page.getByText(REFUSAL)).toBeVisible();
});
