import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const localChromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const localChannel =
  !process.env.CI && !process.env.PW_NO_CHANNEL && fs.existsSync(localChromePath)
    ? 'chrome'
    : undefined;

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/b1-github-pages.spec.ts',
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'pt-BR',
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: localChannel ? { channel: localChannel } : {},
    },
  ],
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
