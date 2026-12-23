import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { qaDraftPublication, qaPublication } from './tests/fixtures/publication';

const origin = 'http://127.0.0.1:4387';
const draftOrigin = 'http://127.0.0.1:4386';
const releaseOrigin = 'http://127.0.0.1:4388';
const release = process.env.PLAYWRIGHT_PR6_RELEASE === '1';
const privateTests = resolve('.pr1-generated/pr3-qa');
mkdirSync(privateTests, { recursive: true });
const folder = mkdtempSync(join(privateTests, 'e2e-'));
const password = process.env.PLAYWRIGHT_PR3_FAKE_PASSWORD ??= randomBytes(20).toString('base64url');
function localServer(url: string, port: string, dbFile: string, publication: Record<string, string>) {
  return {
    command: 'npm run start',
    url,
    env: {
      HOST: '127.0.0.1', PORT: port, APP_ORIGIN: url, TRUSTED_PROXY: '0',
      GOOGLE_SHEETS_CSV_URL: '', ORDERS_WEBHOOK_URL: '', ADMIN_PASSWORD: password,
      ORDERS_DB_PATH: join(folder, dbFile), ...publication,
    },
    reuseExistingServer: false,
  };
}

const releaseServer = release ? [{
  ...localServer(releaseOrigin, '4388', 'release.sqlite', qaPublication),
  command: 'node --import ./tests/fixtures/pr6-network.mjs ./.pr1-generated/pr6-ssr/server/entry.mjs',
  env: {
    ...localServer(releaseOrigin, '4388', 'release.sqlite', qaPublication).env,
    YANDEX_METRIKA_ID: '', LEGAL_ANALYTICS_APPROVED: '0',
    PLAYWRIGHT_PR6_MOCK: '1',
    PLAYWRIGHT_PR6_NOTIFICATION_LOG: process.env.PLAYWRIGHT_PR6_NOTIFICATION_LOG ??= join(folder, 'notifications.ndjson'),
    GOOGLE_SHEETS_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/PR6_TEST/pub?output=csv',
  },
}] : [];

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: {
    baseURL: origin,
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: [
    localServer(origin, '4387', 'orders.sqlite', qaPublication),
    localServer(draftOrigin, '4386', 'draft.sqlite', qaDraftPublication),
    ...releaseServer,
  ],
});
