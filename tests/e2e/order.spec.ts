import { expect, test } from '@playwright/test';

/**
 * Phase 7 gate: a full order at phone width.
 * signup -> profile (Mumbai, veg) -> chat -> ask for a paneer biryani -> preview card
 * -> Confirm -> order placed -> live status reaches Delivered via SSE.
 */
test('phone width: sign up, ask Genie, confirm preview, watch the order go live', async ({ page }) => {
  const email = `e2e_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;

  // 1. sign up
  await page.goto('/signup');
  await page.getByLabel('Name').fill('E2E Tester');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('test-password-123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page).toHaveURL(/\/profile/);

  // 2. profile: city + diet + address
  const citySelect = page.locator('#p-city');
  await expect(citySelect.locator('option', { hasText: 'Mumbai' })).toHaveCount(1);
  await citySelect.selectOption('Mumbai');
  await page.getByText('Vegetarian', { exact: true }).click();
  await page.locator('#p-addr').fill('12 Marine Drive, Flat 4B');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();

  // 3. chat: empty state, then ask for a dish
  await page.goto('/chat');
  await expect(page.getByText('Hi! Tell me what you feel like eating')).toBeVisible();
  await page.getByLabel('Message to Genie').fill('order a paneer biryani');
  await page.getByRole('button', { name: 'Send' }).click();

  // preview card appears; nothing is placed yet
  const preview = page.getByLabel('Order preview');
  await expect(preview).toBeVisible();
  await expect(preview.getByText('Confirm order')).toBeVisible();
  await expect(preview.getByText('Cancel', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Cart', { exact: true })).toContainText('Paneer Biryani');
  await expect(page.getByLabel('Order status', { exact: true })).toHaveCount(0);

  // the tool trace is collapsible (collapsed by default)
  const trace = page.locator('details.trace').last();
  await expect(trace).toBeVisible();
  await trace.locator('summary').click();
  await expect(trace.locator('.trace-item').first()).toContainText('search_restaurants');

  // 4. Confirm -> sends a clear yes -> order placed
  await preview.getByRole('button', { name: 'Confirm order' }).click();
  const statusCard = page.getByLabel('Order status', { exact: true });
  await expect(statusCard).toBeVisible();
  await expect(statusCard).toContainText('Live');
  await expect(page.getByRole('log')).toContainText('Order placed');
  await expect(preview).toHaveCount(0);
  const firstStatus = await statusCard.getAttribute('data-status');
  expect(['PLACED', 'ACCEPTED', 'PREPARING']).toContain(firstStatus);

  // 5. live status updates arrive on their own (SSE + polling fallback) and reach Delivered.
  // SIMULATOR_SPEED=60 with CLOCK_TICKS=1: placed->accepted 1s, preparing 3s, out 10s, delivered 25s.
  await expect(statusCard).not.toHaveAttribute('data-status', 'PLACED', { timeout: 8_000 });
  await expect(statusCard).toHaveAttribute('data-status', 'DELIVERED', { timeout: 60_000 });
  await expect(statusCard.locator('.badge')).toHaveText('Delivered');
  await expect(statusCard.getByText('Delivered', { exact: true }).first()).toBeVisible();

  // 6. phone width: no horizontal overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
