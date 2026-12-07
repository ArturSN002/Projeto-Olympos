import { defineConfig } from '@playwright/test';
import local from './playwright.config';

const pagesUrl = new URL(process.env.OLYMPOS_PAGES_URL || 'https://artursn002.github.io/Projeto-Olympos/');
pagesUrl.pathname = `${pagesUrl.pathname.replace(/\/+$/, '')}/`;

export default defineConfig({
  ...local,
  testMatch: '**/b1-github-pages.spec.ts',
  testIgnore: [],
  projects: process.env.GITHUB_ACTIONS === 'true' ? [{ name: 'chrome', use: { channel: 'chrome' } }] : local.projects,
  timeout: 90_000,
  webServer: undefined,
  use: { ...local.use, baseURL: pagesUrl.href, trace: 'off', screenshot: 'off' },
});
