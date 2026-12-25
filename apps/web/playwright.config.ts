import { defineConfig, devices } from '@playwright/test';

/** With BASE_URL the tests run against a site that is already up. Without it they start one here. */
const { BASE_URL } = process.env;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 60_000,
  // a ball comes every 2.5 s, so some things take a while to change
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL ?? 'http://localhost:3000',
    // the real Chrome, which GitHub's machines have as well
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: devices['Pixel 7'] },
    {
      name: 'laptop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: BASE_URL
    ? undefined
    : [
        {
          command: 'pnpm -F server start',
          url: 'http://localhost:8080/api/health',
          reuseExistingServer: true,
        },
        {
          command: 'pnpm -F web start',
          url: 'http://localhost:3000/robots.txt',
          reuseExistingServer: true,
        },
      ],
});
