import { expect, test } from '@playwright/test';

/**
 * End-to-end gate at phone width:
 * sign up (3 steps) -> discover -> chat -> ask for a paneer biryani -> preview card
 * -> Confirm ("Yes, place it") -> order placed -> live order page -> Delivered via SSE.
 */
test('phone width: sign up, ask Genie, confirm preview, watch the order go live', async ({ page }) => {
  const email = `e2e_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;

  // 1. sign up: three steps with progress
  await page.goto('/signup');
  await page.getByLabel('Name').fill('E2E Tester');
  await page.getByLabel('Email').fill(email);
  await page.locator('#password').fill('test-password-123');
  await page.locator('.auth-card button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Where should we deliver?' })).toBeVisible();
  await page.locator('#city').selectOption('Mumbai');
  await page.locator('#address').fill('12 Marine Drive, Flat 4B');
  await page.locator('.auth-card button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'What do you eat?' })).toBeVisible();
  await page.getByRole('button', { name: 'Vegetarian' }).click();
  await page.locator('.auth-card button[type=submit]').click();

  // 2. lands on Discover as a logged-in user
  await page.waitForURL(/\/discover/);
  await expect(page.locator('.restaurant-card').first()).toBeVisible();
  // header shows one state: avatar button, no Login link
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Log in$/ })).toHaveCount(0);

  // 3. chat: ask to order
  await page.goto('/chat');
  await expect(page.locator('.chat-head')).toContainText('Genie');
  await page.locator('#chat-input').fill('order a paneer biryani');
  await page.getByRole('button', { name: 'Send' }).click();

  // preview card appears; nothing is placed yet
  const preview = page.locator('.preview-card').first();
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await expect(preview).toContainText('Confirm order');
  await expect(preview).toContainText('Total');
  await expect(page.locator('.chat-side')).toContainText('Live cart');
  await expect(page.locator('.trace-row').first()).toBeVisible();

  // 4. Confirm -> sends a clear yes -> order placed
  await preview.getByRole('button', { name: 'Yes, place it' }).click();
  const placed = page.locator('.preview-card', { hasText: 'Order placed' }).first();
  await expect(placed).toBeVisible({ timeout: 30_000 });
  await placed.getByRole('link', { name: /Track order/ }).click();
  await page.waitForURL(/\/orders\//);

  // 5. order page: live status arrives on its own and reaches Delivered.
  // SIMULATOR_SPEED=60 with CLOCK_TICKS=1: placed->accepted 1s, preparing 3s, out 10s, delivered 25s.
  await expect(page.locator('.order-stepper')).toBeVisible();
  await expect(page.locator('.order-stepper')).toContainText('Delivered', { timeout: 60_000 });
  await expect(page.getByText('Delivered. Enjoy!')).toBeVisible({ timeout: 60_000 });

  // 6. phone width: no horizontal overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
