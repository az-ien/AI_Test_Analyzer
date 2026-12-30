import type { Page } from '@playwright/test';

export class LoginPage {
  constructor(private page: Page) {}
  async signIn(password: string) {
    await this.page.goto('/');
    await this.page.getByLabel('Email').fill('qa@example.test');
    await this.page.getByLabel('Password').fill(password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
  }
  get error() {
    return this.page.getByRole('alert');
  }
}

export class ProductsPage {
  constructor(private page: Page) {}
  get title() {
    return this.page.getByRole('heading', { name: 'Products' });
  }
  get filter() {
    return this.page.getByRole('button', { name: 'Filter by brand' });
  }
  get results() {
    return this.page.getByRole('listitem');
  }
  async search(term: string) {
    await this.page.goto('/products');
    await this.page.getByRole('searchbox').fill(term);
    await this.page.getByRole('button', { name: 'Search' }).click();
  }
}

export class CheckoutPage {
  constructor(private page: Page) {}
  async open() {
    await this.page.goto('/checkout');
  }
  async waitForShipping() {
    await this.page.waitForResponse('**/api/shipping', { timeout: 1500 });
  }
  async placeOrder() {
    const response = this.page.waitForResponse('**/api/orders');
    await this.page.getByRole('button', { name: 'Place order' }).click();
    return response;
  }
}
