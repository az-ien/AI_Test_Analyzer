import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '../test-results/sample',
  retries: 2,
  workers: 2,
  timeout: 10000,
  expect: { timeout: 1200 },
  reporter: [
    ['list'],
    ['json', { outputFile: '../reports/sample.json' }],
    ['html', { outputFolder: '../reports/playwright-report', open: 'never' }],
  ],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: {
    baseURL: 'http://127.0.0.1:4179',
    headless: true,
    launchOptions: { args: ['--no-sandbox'] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'npm start -w @analyzer/demo-store',
    url: 'http://127.0.0.1:4179',
  },
});
