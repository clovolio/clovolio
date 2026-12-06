import { defineConfig, devices } from '@playwright/test';

// Locally you can reuse an installed browser: PW_CHANNEL=msedge (or chrome) pnpm test:e2e.
// The nightly workflow also runs WebKit: PW_BROWSER=webkit.
const channel = process.env.PW_CHANNEL;
const webkit = process.env.PW_BROWSER === 'webkit';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
    ...(channel ? { channel } : {}),
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...(webkit ? devices['Desktop Safari'] : devices['Desktop Chrome']),
        viewport: { width: 1280, height: 900 },
        ...(channel ? { channel } : {}),
      },
    },
    {
      name: 'phone',
      use: {
        ...(webkit ? devices['iPhone 14'] : devices['Pixel 7']),
        viewport: { width: 390, height: 844 },
        ...(channel ? { channel } : {}),
      },
    },
  ],
  webServer: {
    command: 'node tests/serve.mjs',
    url: 'http://localhost:3100/api/v1/health/liveness',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
