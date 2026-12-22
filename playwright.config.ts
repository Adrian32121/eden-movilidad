import { defineConfig, devices } from '@playwright/test';

const useSystemEdge = process.platform === 'win32' && !process.env.CI;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 12_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    ...(useSystemEdge ? { channel: 'msedge' } : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(useSystemEdge ? { channel: 'msedge' } : {}),
      },
    },
  ],
  webServer: [
    {
      command: 'npm run dev:api',
      url: 'http://localhost:4000/api/v1/health',
      reuseExistingServer: true,
      timeout: 45_000,
    },
    {
      command: 'npm run dev:console',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 45_000,
    },
    {
      command: 'npm run dev:driver',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 45_000,
    },
    {
      command: 'npm run dev:citizen',
      url: 'http://localhost:5175',
      reuseExistingServer: true,
      timeout: 45_000,
    },
  ],
});
