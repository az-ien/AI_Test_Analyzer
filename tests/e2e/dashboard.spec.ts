import { test, expect } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test('Dashboard /: upload JSON, filter, sort, search, and expand the actual error', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(page.getByText('Sample report')).toBeVisible();
  await page.getByRole('button', { name: 'Upload report' }).click();
  await expect(page.getByRole('button', { name: 'View results' })).toBeDisabled();
  const sample = existsSync('reports/sample.json');
  await page
    .getByLabel('Report and artifacts')
    .setInputFiles(sample ? 'reports/sample.json' : 'examples/playwright.json');
  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Sample report')).toHaveCount(0);
  await expect(page.getByRole('listitem')).toHaveCount(6);
  await expect(page.getByText('33.3%')).toBeVisible();
  await expect(page.locator('.stat strong')).toHaveText(['6', '2', '4', '0', '0']);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  const screenshot = await page.screenshot({
    path: process.env.UPDATE_DOCS ? 'docs/dashboard.png' : undefined,
    fullPage: true,
    animations: 'disabled',
  });
  await info.attach('Run overview', { body: screenshot, contentType: 'image/png' });
  await page.getByRole('button', { name: /^Failed/ }).click();
  await expect(page.getByRole('listitem')).toHaveCount(4);
  await page.getByRole('button', { name: 'Duration' }).click();
  await page.getByLabel('Search tests').fill('Filter products');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: /Filter products/ }).click();
  await expect(page.locator('details[open] > pre.error')).toContainText('element(s) not found');
  await expect(page.getByText(/^Attempt \d/)).toHaveCount(sample ? 3 : 1);
  await page.getByText('Stack trace', { exact: true }).first().click();
  await expect(page.locator('details[open] details[open] pre')).toContainText('.spec.ts');
  await page.getByRole('button', { name: /Analyze \d+ failures/ }).click();
  await expect(page.getByRole('button', { name: /Analyze \d+ failures/ })).toBeEnabled();
  await expect(page.getByLabel('Failure analysis')).toContainText('Locator failure');
  await expect(page.getByLabel('Failure analysis')).toContainText('Mock analysis');
  await expect(page.getByLabel('Failure analysis')).toContainText('confidence');
  await page.getByLabel('Clear search').click();
  await page.getByRole('button', { name: /^Passed/ }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: /^Skipped/ }).click();
  await page.getByText('Clear filters').click();
  await expect(page.getByRole('listitem')).toHaveCount(6);
});

test('Dashboard /: saved history lists an uploaded run and opens failure analysis', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Upload report' }).click();
  await page.getByLabel('Report and artifacts').setInputFiles('examples/playwright.json');
  await page.getByRole('button', { name: 'View results' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /Analyze \d+ failures/ }).click();
  await expect(page.getByRole('button', { name: /Analyze \d+ failures/ })).toBeEnabled();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.getByLabel('Saved runs')).toContainText('playwright.json');
  await expect(page.getByLabel('Frequently failing tests')).toContainText('Filter products by brand');
  await expect(page.getByLabel('Recurring categories')).toContainText('Locator failure');
  await page.getByRole('button', { name: 'Failure analysis' }).click();
  await expect(page.getByRole('heading', { name: 'Failure analysis' })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(4);
});

test('Dashboard /: malformed JSON leaves the previous report intact', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Upload report').click();
  await page
    .getByLabel('Report and artifacts')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await page.getByText('View results').click();
  await expect(page.getByRole('alert')).toContainText('Invalid JSON');
  await page.getByRole('button', { name: 'Remove bad.json' }).click();
  await expect(page.getByText('View results')).toBeDisabled();
  await page.getByText('Cancel').click();
  await expect(page.getByText('Sample report')).toBeVisible();
});

test('Dashboard /: narrow layout, dark mode and example download', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByLabel('Dark theme').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByText('33.3%')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await info.attach('Mobile', {
    body: await page.screenshot({
      fullPage: true,
      animations: 'disabled',
      path: process.env.UPDATE_DOCS ? 'docs/mobile.png' : undefined,
    }),
    contentType: 'image/png',
  });
  await page.getByLabel('Report guide').click();
  const pending = page.waitForEvent('download');
  await page.getByText('Download example JSON').click();
  const download = await pending;
  expect(JSON.parse(readFileSync(await download.path(), 'utf8')).suites[0].specs).toHaveLength(6);
});

test.describe('Generated demo evidence', () => {
  test.skip(!existsSync('reports/sample.json'), 'Generate demo artifacts with npm run test:sample first');
  test('Dashboard /: associate a real execution log and inspect a screenshot and trace', async ({ page }) => {
    const dir = 'test-results/sample/store-Filter-products-by-brand-chromium';
    const log = readdirSync(dir).find((f) => f.endsWith('.txt'))!;
    await page.goto('/');
    await page.getByText('Upload report').click();
    await page
      .getByLabel('Report and artifacts')
      .setInputFiles([
        'reports/sample.json',
        `${dir}/${log}`,
        `${dir}/trace.zip`,
        `${dir}/test-failed-1.png`,
      ]);
    await page.getByText('View results').click();
    await page.getByText('Run attachments (3)').click();
    await page.getByText(/trace.zip · .*Run only/).click();
    await expect(page.getByText(/Trace ZIP directory validated/)).toBeVisible();
    await page.getByText(/test-failed-1.png · .*Run only/).click();
    await expect
      .poll(() =>
        page.getByAltText('Uploaded screenshot').evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: /Filter products/ }).click();
    await page.locator('li .attachment summary').click();
    await expect(page.locator('li .attachment pre')).toContainText('GET /products');
  });
  test('Offline sample HTML preserves the run and downloads embedded evidence', async ({ page }) => {
    await page.goto(pathToFileURL(resolve('reports/playwright-report/index.html')).href);
    await page.getByText('Filter products by brand', { exact: true }).first().click();
    await expect(page.locator('#playwrightReportBase64')).toHaveCount(1);
    for (const [label, extension] of [
      ['screenshot', '.png'],
      ['trace', '.zip'],
    ] as const) {
      const link = page.getByRole('link', { name: label, exact: true }).first();
      await expect(link).toBeVisible();
      const download = page.waitForEvent('download', { timeout: 5000 });
      await link.click();
      const attachment = await download;
      expect(attachment.suggestedFilename()).toMatch(new RegExp(`\\${extension}$`));
      expect(readFileSync(await attachment.path()).length).toBeGreaterThan(0);
    }
  });
});
