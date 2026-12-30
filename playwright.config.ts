import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  retries: 2,
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results/analyzer',
  use: {
    baseURL: 'http://127.0.0.1:5190',
    browserName: 'chromium',
    headless: true,
    launchOptions: { args: ['--no-sandbox'] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: process.env.TEST_BUILD ? {
    command: 'npm start',
    url: 'http://127.0.0.1:5190',
    env: {
      PORT: '5190',
      ANALYZER_AI_MODE: 'mock',
      ANALYZER_DB: 'test-results/analyzer-test.sqlite',
      ANALYZER_RESET: '1',
    },
  } : [
    {
      command: 'tsx backend/src/server.ts',
      port: 3190,
      env: {
        PORT: '3190',
        ANALYZER_AI_MODE: 'mock',
        ANALYZER_DB: 'test-results/analyzer-test.sqlite',
        ANALYZER_RESET: '1',
      },
    },
    {
      command: 'npm run dev -w frontend -- --port 5190',
      url: 'http://127.0.0.1:5190',
      env: { PORT: '3190' },
    },
  ],
});
