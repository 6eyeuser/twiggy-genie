import { expect, test, type Page } from '@playwright/test';

async function signup(page: Page, email: string, name: string) {
  await page.goto('/signup');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.locator('#password').fill('test-password-123');
  await page.locator('.auth-card button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Where should we deliver?' })).toBeVisible();
  await page.locator('#city').selectOption('Mumbai');
  await page.locator('#address').fill('12 Marine Drive, Flat 4B');
  await page.locator('.auth-card button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'What do you eat?' })).toBeVisible();
  await page.getByRole('button', { name: 'Non-veg' }).click();
  await page.locator('.auth-card button[type=submit]').click();
  await page.waitForURL(/\/discover/);
}

async function addFirstDish(page: Page, name: string) {
  const form = page.locator('.group-name-form');
  if (await form.isVisible().catch(() => false)) {
    await form.locator('input').fill(name);
    await form.getByRole('button', { name: 'Continue' }).click();
  }
  const dish = page.locator('.group-dish').first();
  const dishName = (await dish.locator('span').first().innerText()).trim();
  await dish.getByRole('button', { name: /^Add / }).click();
  await expect(dish).toContainText('×1 in bill');
  return dishName;
}

test('group order: logged-in participant joins, host locks and places, everyone tracks their share', async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const hostPage = await hostCtx.newPage();
  const guestPage = await guestCtx.newPage();

  await signup(hostPage, `group_host_${Date.now()}@example.com`, 'Host');
  await hostPage.goto('/restaurants/R001');
  await hostPage.getByRole('button', { name: 'Start Group Order' }).click();
  const link = hostPage.locator('.group-link-bar a');
  await expect(link).toBeVisible();
  const groupPath = new URL(await link.getAttribute('href') || '', 'http://localhost:3000').pathname;
  const code = groupPath.split('/').pop()!;

  await hostPage.goto(groupPath);
  await expect(hostPage.locator('.group-status-pill')).toHaveText('OPEN');
  await addFirstDish(hostPage, 'Host');

  await signup(guestPage, `group_guest_${Date.now()}@example.com`, 'Meera');
  await guestPage.goto(groupPath);
  await addFirstDish(guestPage, 'Meera');
  await expect(guestPage.locator('.group-participant')).toHaveCount(2);
  await expect(guestPage.locator('.group-my-share')).toBeVisible();
  await expect(guestPage.getByRole('button', { name: 'Lock Order' })).toHaveCount(0);

  await hostPage.reload();
  await expect(hostPage.locator('.group-participant')).toHaveCount(2);
  await hostPage.getByRole('button', { name: 'Preview group order' }).click();
  await expect(hostPage.locator('.group-status-pill')).toHaveText('LOCKED');
  await expect(hostPage.locator('.group-preview-box')).toContainText('Preview ready');
  await hostPage.getByRole('button', { name: 'Confirm and place' }).click();
  await expect(hostPage.locator('.group-placed-banner')).toContainText('Order placed');
  await expect(hostPage.locator('.group-status-pill')).toHaveText('PLACED');

  const orderPath = new URL(await hostPage.locator('.group-placed-banner a', { hasText: 'Track order' }).getAttribute('href') || '', 'http://localhost:3000').pathname;

  await guestPage.reload();
  await expect(guestPage.locator('.group-status-pill')).toHaveText('PLACED');
  await guestPage.getByRole('link', { name: /Track order/ }).first().click();
  await guestPage.waitForURL(new RegExp(orderPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await expect(guestPage.locator('.order-group-banner')).toContainText(`GROUP ORDER · ${code}`);
  await expect(guestPage.locator('.order-group-banner')).toContainText('joined this group order');
  await expect(guestPage.locator('.order-group-banner')).toContainText('Your share');
  await expect(guestPage.locator('.order-stepper')).toBeVisible();
  await expect(guestPage.getByRole('button', { name: /Reorder/ })).toHaveCount(0);

  await guestPage.goto('/orders');
  await expect(guestPage.locator('.order-group-line', { hasText: code })).toBeVisible();
  await expect(guestPage.getByRole('button', { name: 'Reorder' })).toHaveCount(0);

  const overflow = await guestPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await hostCtx.close();
  await guestCtx.close();
});
