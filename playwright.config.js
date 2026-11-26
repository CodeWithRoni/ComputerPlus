import { defineConfig } from '@playwright/test';

const origin = 'http://localhost:5188';

export default defineConfig({
  testDir: './test',
  timeout: 45000,
  workers: 1,
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}),
  },
  webServer: {
    command: 'npm run build && npm start',
    url: origin + '/health',
    env: { HOST: '127.0.0.1', PORT: '5188', STORE_URL: origin, PUBLIC_API_URL: origin },
    reuseExistingServer: false,
  },
});
