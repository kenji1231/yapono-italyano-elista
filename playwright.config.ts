import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4387';

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL: origin,
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: 'npm run start',
    url: origin,
    env: { HOST: '127.0.0.1', PORT: '4387', GOOGLE_SHEETS_CSV_URL: '' },
    reuseExistingServer: false,
  },
});
