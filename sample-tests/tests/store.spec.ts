import { test as base, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { CheckoutPage, LoginPage, ProductsPage } from '../pages/store';

const test = base.extend({
  page: async ({ page }, use, info) => {
    const lines: string[] = [];
    page.on('response', (r) =>
      lines.push(`${r.request().method()} ${new URL(r.url()).pathname} → ${r.status()}`),
    );
    await use(page);
    if (info.status !== info.expectedStatus) {
      const path = info.outputPath(`execution-${info.testId}-${info.retry}.txt`);
      await writeFile(path, lines.join('\n'));
      info.attachments.push({ name: 'execution log', contentType: 'text/plain', path });
    }
  },
});

test('Sign in with valid credentials', async ({ page }) => {
  await new LoginPage(page).signIn('demo-only');
  await expect(new ProductsPage(page).title).toBeVisible();
});

test('Reject an invalid password', async ({ page }) => {
  const login = new LoginPage(page);
  await login.signIn('incorrect');
  await expect(login.error).toHaveText('Invalid email or password');
});

// These four expectations intentionally disagree with the fixture.
test('Filter products by brand', async ({ page }) => {
  await page.goto('/products');
  await expect(new ProductsPage(page).filter).toBeVisible();
});

test('Search returns three matching products', async ({ page }) => {
  const products = new ProductsPage(page);
  await products.search('headphones');
  await expect(products.results).toHaveCount(3);
});

test('Load shipping rates at checkout', async ({ page }) => {
  const checkout = new CheckoutPage(page);
  await checkout.open();
  await checkout.waitForShipping();
});

test('Place an order successfully', async ({ page }) => {
  const checkout = new CheckoutPage(page);
  await checkout.open();
  const response = await checkout.placeOrder();
  expect(response.status(), `POST /api/orders: ${await response.text()}`).toBe(201);
});
