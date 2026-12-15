import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Accessibility (axe-core): /login has zero critical/serious violations', async ({ page }) => {
  await page.goto('/login', { waitUntil: 'networkidle' });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  if (seriousOrCritical.length > 0) {
    console.log('A11Y VIOLATIONS:', seriousOrCritical.map((v) => `${v.impact}: ${v.id} (${v.nodes.length})`));
  }
  expect(seriousOrCritical, `Found ${seriousOrCritical.length} serious/critical a11y issues`).toEqual([]);
});
