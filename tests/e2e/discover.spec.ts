import { expect, test } from '@playwright/test';

async function freshUser(page: import('@playwright/test').Page) {
  const email = `e2e_discover_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;
  let res = await page.request.post('/api/auth/signup', { data: { email, password: 'test-password-123', name: 'Discover Tester' } });
  expect(res.status()).toBe(200);
  res = await page.request.put('/api/me', { data: { address: '12 Marine Drive, Flat 4B', city: 'Mumbai', diet: 'veg', allergens: [], default_budget: null } });
  expect(res.status()).toBe(200);
}

test('RIGHT NOW chips set real filters, highlight, toggle off, and update results', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await freshUser(page);

  // Make the chip set deterministic: the real API picks the meal by the current IST hour.
  await page.route('**/api/suggestions**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        city: 'Mumbai',
        time_label: '13:00 IST',
        time_bucket: 'lunch',
        weather: null,
        suggestions: [
          { label: 'Jain lunch in 30 minutes', query: '', diet: 'jain', max_eta: '30', reason: 'Lunchtime in Mumbai' },
          { label: 'Quick thali', query: 'thali', reason: 'Fast and filling for lunch' },
        ],
      }),
    }),
  );

  await page.goto('/discover');
  await expect(page.locator('.restaurant-card').first()).toBeVisible();

  const jain = page.getByRole('button', { name: 'Jain lunch in 30 minutes' });
  await expect(jain).toBeVisible();
  await jain.click();

  await expect(page).toHaveURL(/diet=jain/);
  await expect(page).toHaveURL(/max_eta_minutes=30/);
  await expect(jain).toHaveAttribute('aria-pressed', 'true');
  await expect(jain).toHaveClass(/chip-on/);

  const countLabel = page.locator('span[aria-live="polite"]');
  await expect(countLabel).toContainText('found');

  // Every rendered result must honor the chip's ETA filter.
  const cards = page.locator('.restaurant-card');
  const cardCount = await cards.count();
  for (let i = 0; i < cardCount; i += 1) {
    const text = await cards.nth(i).innerText();
    const eta = /⏱\s*(\d+)\s*min/.exec(text);
    expect(eta, text).toBeTruthy();
    expect(Number(eta![1])).toBeLessThanOrEqual(30);
  }

  // Clicking the active chip again turns it off.
  await jain.click();
  await expect(jain).toHaveAttribute('aria-pressed', 'false');
  await expect(page).not.toHaveURL(/diet=jain/);
  await expect(page).not.toHaveURL(/max_eta_minutes=30/);

  // "Quick thali" uses a dish query and shows new results.
  const thali = page.getByRole('button', { name: 'Quick thali' });
  const results = page.waitForResponse((r) => r.url().includes('/api/restaurants') && r.url().includes('query=thali'));
  await thali.click();
  await results;
  await expect(page).toHaveURL(/query=thali/);
  await expect(thali).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.restaurant-card').first()).toBeVisible();
});
