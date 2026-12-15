import { test, expect, Page } from '@playwright/test';

async function attachErrorCollectors(page: Page) {
  const httpErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/auth/logout')) {
      httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { httpErrors, pageErrors };
}

async function loginAs(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  const emailInput = page.locator('input:not([type="password"])').first();
  await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
  await emailInput.fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
}

test.describe('Fly Foreign CRM & HRM — Main Workflows E2E', () => {
  test('Super Admin: all core routes & finance tabs load with zero 4xx/5xx', async ({ page }) => {
    const { httpErrors, pageErrors } = await attachErrorCollectors(page);

    await loginAs(page, 'yousuf91013@gmail.com', 'Yousuf5656');
    await expect(page.locator('body')).toContainText(/Management Dashboard|Fly Foreign/i);

    const routes = ['/crm', '/travel-ops', '/finance', '/documents', '/attendance', '/portals', '/track'];
    for (const r of routes) {
      await page.goto(r, { waitUntil: 'networkidle' });
      await expect(page.locator('body')).not.toBeEmpty();
    }

    // Check all 5 tabs on /finance
    await page.goto('/finance', { waitUntil: 'networkidle' });
    const tabLabels = [
      /Double-Entry GL/i,
      /P&L & Branch Reports/i,
      /Payroll & Bi-Weekly Benefits/i,
      /Commission Engine/i,
      /Invoices & Payments/i,
    ];
    for (const label of tabLabels) {
      const btn = page.getByRole('button', { name: label }).first();
      await expect(btn).toBeVisible();
      await btn.click();
      await page.waitForTimeout(400);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(httpErrors, `HTTP >= 400 errors: ${httpErrors.join(' | ')}`).toEqual([]);
  });

  test('Employee (alex@gmail.com): dashboard, salary schedule 2027 & payslip modal', async ({ page }) => {
    const { httpErrors, pageErrors } = await attachErrorCollectors(page);

    await loginAs(page, 'alex@gmail.com', 'Yousuf5656');
    await expect(page.locator('body')).toContainText(/Monthly Salary Schedule/i);

    // Switch year to 2027 and open Jan Pending payslip modal
    const yearSelect = page.getByLabel('Select Salary Schedule Year');
    await expect(yearSelect).toBeVisible();
    await yearSelect.selectOption('2027');
    await expect(page.locator('body')).toContainText('Monthly Salary Schedule (2027)');

    const janBtn = page.getByRole('button', { name: /Jan\s*Pending/i }).first();
    await expect(janBtn).toBeEnabled();
    await janBtn.click();

    await expect(page.locator('body')).toContainText(/OFFICIAL CORPORATE PAYSLIP/i);
    await expect(page.locator('body')).toContainText('FF-PAY-2027-01-6410');

    await page.getByRole('button', { name: /Close/i }).first().click();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(httpErrors, `HTTP >= 400 errors on Employee /: ${httpErrors.join(' | ')}`).toEqual([]);
  });
});
