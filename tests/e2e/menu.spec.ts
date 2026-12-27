import { expect, test } from '@playwright/test';

async function freshUser(page: import('@playwright/test').Page) {
  const email = `e2e_menu_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;
  let res = await page.request.post('/api/auth/signup', { data: { email, password: 'test-password-123', name: 'Menu Tester' } });
  expect(res.status()).toBe(200);
  res = await page.request.put('/api/me', { data: { address: '12 Marine Drive, Flat 4B', city: 'Mumbai', diet: 'veg', allergens: [], default_budget: null } });
  expect(res.status()).toBe(200);
}

test('menu book, scroll view and dish story work at desktop width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await freshUser(page);
  await page.goto('/discover');
  const card = page.locator('.restaurant-card').first();
  await expect(card).toBeVisible();
  await page.waitForLoadState('networkidle');
  await card.click();
  await page.waitForURL(/\/restaurants\//);

  // safe-only toggle + hidden count
  const safeToggle = page.getByRole('switch');
  await expect(safeToggle).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.rest-toolbar')).toContainText('hidden for your diet or allergies');
  await safeToggle.click();
  await expect(safeToggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.rest-toolbar')).toContainText('visible and locked');
  await safeToggle.click();

  // open book view (grid is the default)
  await page.getByRole('button', { name: /book view/i }).click();
  await expect(page.locator('.book-cover')).toBeVisible();

  // BOOK: cover -> open -> contents -> category spread -> dish page
  await page.locator('.book-cover').click();
  await expect(page.locator('.book-stage')).toBeVisible();
  await page.locator('.book-nav').getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.book-contents')).toBeVisible();
  await page.locator('.book-nav').getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.book-dish').first()).toBeVisible();
  // tabs jump between categories
  const tabs = page.locator('.book-tab');
  if ((await tabs.count()) > 1) {
    await tabs.nth(1).click();
    await expect(page.locator('.book-tabs .book-tab[aria-selected="true"]')).toHaveCount(1);
  }
  // close and reopen: remembers the spread
  await page.getByRole('button', { name: 'Close menu book' }).click();
  await expect(page.locator('.book-cover')).toBeVisible();
  await page.locator('.book-cover').click();
  await expect(page.locator('.book-dish').first()).toBeVisible();

  // dish page from the book
  const dishLink = page.locator('.book-dish-art').first();
  await dishLink.click();
  await page.waitForURL(/\/dishes\//);
  await expect(page.getByText('Representative illustration')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to cart' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await expect(page.getByRole('link', { name: /items in cart|item in cart/i })).toBeVisible();
});

test('reduced motion shows a plain scroll menu list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await freshUser(page);
  await page.goto('/discover');
  const firstCard = page.locator('.restaurant-card').first();
  await expect(firstCard).toBeVisible();
  await page.waitForLoadState('networkidle');
  await firstCard.click();
  await page.waitForURL(/\/restaurants\//);
  await page.getByRole('button', { name: /scroll view/i }).click();
  await expect(page.getByText('Reduced motion: plain list')).toBeVisible();
  await expect(page.locator('.scroll-plain .scroll-dish').first()).toBeVisible();
});

test('scroll view keeps the stage pinned while the track moves horizontally', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await freshUser(page);
  await page.goto('/discover');
  const firstCard = page.locator('.restaurant-card').first();
  await expect(firstCard).toBeVisible();
  await page.waitForLoadState('networkidle');
  await firstCard.click();
  await page.waitForURL(/\/restaurants\//);
  await page.getByRole('button', { name: /scroll view/i }).click();
  await expect(page.locator('.scroll-stage')).toBeVisible();
  const stage = page.locator('.scroll-stage');
  // engage sticky first
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  const topBefore = await stage.evaluate((el) => el.getBoundingClientRect().top);
  // scroll down a bit more
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(300);
  const topAfter = await stage.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(topAfter - topBefore)).toBeLessThan(5);
  const track = page.locator('.scroll-track');
  const transformAfter = await track.evaluate((el) => getComputedStyle(el).transform);
  expect(transformAfter).not.toBe('none');
});
